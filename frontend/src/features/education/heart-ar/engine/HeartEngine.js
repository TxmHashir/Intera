/**
 * HeartEngine — orchestrates the Interactive Human Heart AR. Two modes share one
 * code path and one set of controls:
 *   • preview — plain dark background, our own renderer, no camera. Built first;
 *     it's the laptop test rig and the fallback when the camera is refused.
 *   • ar      — MindARThree owns the renderer/scene/camera and the camera stream;
 *     our content hangs off anchor.group so it locks to the printed picture.
 *
 * three stays at r187 (see vite.config.js for the MindAR import shim). HTTPS or
 * localhost is required for the camera in AR mode.
 *
 * Author: Muhammad Hashir Javed
 */
import {
  ACESFilmicToneMapping,
  Clock,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Plane,
  Quaternion,
  Raycaster,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MindARThree } from "mind-ar/dist/mindar-image-three.prod.js";
import { buildHeartModel } from "./heartModel.js";
import { BloodFlow } from "./bloodFlow.js";
import { makeLabelData, projectLabels, pickMeshAt } from "./labels.js";
import { attachGestures } from "../../shared/gestures.js";

export const MODEL_URL = "/models/heart.glb";
export const TARGET_URL = "/ar-targets/targets.mind";

const SCALE_MIN = 0.5;
const SCALE_MAX = 3;
const ROT_SPEED = 0.01;
// Drag-to-move sensitivity: world units per screen pixel. The heart fits ~0.9
// units, so ~0.004 means a ~220px drag slides it about one heart-width.
const PAN_SPEED = 0.004;
const PAN_LIMIT = 1.6; // how far from the target the heart may be parked
const EXPLODE_SMOOTH = 0.2; // seconds
const HOLD_MS = 3500; // keep the heart put after the target is lost (spec §7)
const FADE_MS = 900;
const KEEP_Z = -2.6; // where the heart parks in "Keep on screen"

// WebXR world placement (drop on the floor, walk around it). The model is ~0.9
// units tall at scale 1, which in XR = metres, so start small and allow a wide
// pinch range. XR scale limits differ from preview/image-AR.
const XR_START_SCALE = 0.3; // ~27 cm tall to begin with
const XR_SCALE_MIN = 0.1;
const XR_SCALE_MAX = 8;

// Two-stage smoothing of the tracking pose. Stage 1 is MindAR's own One-Euro
// filter (kept fairly responsive so it adds little lag); stage 2 is OUR
// exponential easing below, which is the dominant jitter remover. Splitting it
// this way gives a steady lock without the floaty lag of over-smoothing in one
// stage. (cutoff = minCF + beta·|speed|; higher beta = more responsive/raw.)
const FILTER_MIN_CF = 0.001;
const FILTER_BETA = 30;

// Stage 2: the heart eases toward the raw tracked pose instead of snapping to it
// each frame — this is what actually kills the shaking (a floating model
// amplifies small angular jitter). Larger TRACK_TAU = steadier, slightly laggier.
const TRACK_TAU = 0.22; // seconds

export class HeartEngine {
  constructor({ container, callbacks = {} }) {
    this.container = container;
    this.cb = callbacks;
    this.mode = null;
    this.clock = new Clock();
    this.raycaster = new Raycaster();

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.mindar = null;
    this.anchor = null;
    this.trackGroup = null; // our smoothed carrier (eases toward the raw anchor pose)
    this._snapNext = false;
    this._tPos = new Vector3();
    this._tQuat = new Quaternion();
    this._tScl = new Vector3();
    this.pmrem = null;
    this.envRT = null;
    this.detachGestures = null;

    this.model = null;
    this.flow = null;
    this.labelData = [];

    // control + interaction state
    this.userRot = { x: 0, y: 0 };
    this.userScale = 1;
    this.userOffset = { x: 0, y: 0 }; // drag-to-move offset from the anchor
    this._scaleMin = SCALE_MIN; // pinch limits (widened in XR world mode)
    this._scaleMax = SCALE_MAX;

    // WebXR world-placement state
    this.xrSession = null;
    this.placeGroup = null; // holds the heart at its placed floor spot
    this.reticle = null; // floor ring shown until you tap to place
    this._hitTestSource = null;
    this._placed = false;
    this._placing = true; // true = waiting for a tap to place / re-place
    this._pinchStartScale = 1;
    this.beatOn = true;
    this.flowOn = false;
    this.labelsOn = true;
    this.explodeTarget = 0;
    this.explodeCurrent = 0;
    this.cutOn = false;
    this.keptOnScreen = false;

    // cut plane (defined in userPivot-local space, normal toward the back)
    this._localPlane = new Plane(new Vector3(0, 0, -1), 0);
    this._worldPlane = new Plane();
    this._cutT = 0.5;

    // flow/see-through change tracking (avoid redundant material updates)
    this._flowVisible = null;
    this._seeThrough = null;

    // tracking-loss fade
    this._tracked = false;
    this._lostAt = 0;
    this._vis = 1;
    this._visTarget = 1;
    this._jumpSkips = 0; // consecutive outlier (garbage) poses rejected

    // perf governor
    this._fpsSamples = [];
    this._lowPerf = false;
    this._belowSince = 0;

    this._render = this._render.bind(this);
    this._renderXR = this._renderXR.bind(this);
    this._onXRSelect = this._onXRSelect.bind(this);
  }

  /** Does this device/browser support WebXR world placement (immersive-ar)? */
  static async isWorldARSupported() {
    try {
      return !!(await navigator.xr?.isSessionSupported?.("immersive-ar"));
    } catch {
      return false;
    }
  }

  // ------------------------------------------------------------- model loading
  async loadModel() {
    this.cb.onStatus?.("loading");
    const loader = new GLTFLoader(); // heart.glb is not Draco/Meshopt: no decoder
    let gltf;
    try {
      gltf = await loader.loadAsync(MODEL_URL, (ev) => {
        if (ev.total) this.cb.onProgress?.(ev.loaded / ev.total);
      });
    } catch (err) {
      this.cb.onStatus?.(
        "asset-missing",
        `public/models/heart.glb — ${err?.message || err}`,
      );
      return false;
    }
    this.model = buildHeartModel(gltf);
    this.flow = new BloodFlow(this.model.scene);
    this.flow.setEnabled(false);
    this.labelData = makeLabelData(this.model.meshesByName);
    this._applyBeat();
    // eslint-disable-next-line no-console
    console.info("[HeartAR] meshes:", [...this.model.meshesByName.keys()]);
    return true;
  }

  // --------------------------------------------------------------- preview mode
  async startPreview() {
    this.mode = "preview";
    this.renderer = new WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    this._tuneRenderer();
    this.renderer.setSize(
      this.container.clientWidth || 1,
      this.container.clientHeight || 1,
    );
    this.renderer.domElement.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;touch-action:none;";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(
      45,
      (this.container.clientWidth || 1) / (this.container.clientHeight || 1),
      0.01,
      100,
    );
    this.camera.position.set(0, 0, 2.6);

    this._setupLighting();
    this.scene.add(this.model.userPivot);
    this._bindResize();
    // Bind to the stage container, not the canvas: in AR, MindAR inserts its own
    // video alongside the canvas and controls their stacking, so touches may land
    // on the video. The container wraps both, and events bubble up to it.
    this._bindGestures(this.container);

    this.renderer.setAnimationLoop(this._render);
    this.cb.onStatus?.("ready-preview");
  }

  // -------------------------------------------------------------------- AR mode
  async startAR() {
    // Check the target exists first, so we never open the camera just to fail.
    // A dev server answers a MISSING file with the SPA index.html (200, text/html),
    // so "200" alone is a false positive — the response must not be HTML.
    let targetOk = false;
    try {
      const res = await fetch(TARGET_URL, { method: "HEAD" });
      const ct = res.headers.get("content-type") || "";
      targetOk = res.ok && !ct.includes("text/html");
    } catch {
      targetOk = false;
    }
    if (!targetOk) {
      this.cb.onStatus?.("target-missing", "public/ar-targets/targets.mind");
      return false;
    }

    this.mode = "ar";
    try {
      this.mindar = new MindARThree({
        container: this.container,
        imageTargetSrc: TARGET_URL,
        uiLoading: "no",
        uiScanning: "no",
        uiError: "no",
        maxTrack: 1,
        filterMinCF: FILTER_MIN_CF, // steadier lock (less jitter) — see constants
        filterBeta: FILTER_BETA,
      });
      this.renderer = this.mindar.renderer;
      this.scene = this.mindar.scene;
      this.camera = this.mindar.camera;
      this._tuneRenderer();
      this.renderer.domElement.style.touchAction = "none";

      this.anchor = this.mindar.addAnchor(0);
      // anchor.group holds MindAR's RAW pose (we leave it empty). The heart rides
      // on our own trackGroup, which eases toward that pose each frame.
      this.trackGroup = new Group();
      this.trackGroup.visible = false;
      this.scene.add(this.trackGroup);
      this.trackGroup.add(this.model.userPivot);
      this.anchor.onTargetFound = () => this._onFound();
      this.anchor.onTargetLost = () => this._onLost();

      this._setupLighting();
      this._bindGestures(this.container);

      // requests the camera. Race a timeout so a bad/incompatible target can
      // never hang the UI forever on "Loading…".
      await Promise.race([
        this.mindar.start(),
        new Promise((_, reject) =>
          setTimeout(
            () =>
              reject(new Error("Tracker did not start (check targets.mind).")),
            15000,
          ),
        ),
      ]);
      this.renderer.setAnimationLoop(this._render);
      this.cb.onStatus?.("ready-ar");
      return true;
    } catch (err) {
      const e = err;
      const denied =
        e?.name === "NotAllowedError" || e?.name === "SecurityError";
      this.cb.onStatus?.(
        denied ? "camera-denied" : "camera-error",
        e?.message || String(e),
      );
      return false;
    }
  }

  // ------------------------------------------------- WebXR world placement mode
  /** Drop the heart on the floor and walk around it (ARCore / Android Chrome).
   *  overlayEl is the DOM element shown over the camera feed during the session. */
  async startXR(overlayEl) {
    this.mode = "xr";
    this._scaleMin = XR_SCALE_MIN;
    this._scaleMax = XR_SCALE_MAX;
    this.userScale = XR_START_SCALE;
    this.userRot = { x: 0, y: 0 };

    try {
      // Request the session FIRST, while the button tap's user-activation is still
      // valid. A long model download before this would expire it → permission error.
      const session = await navigator.xr.requestSession("immersive-ar", {
        requiredFeatures: ["hit-test"],
        optionalFeatures: ["local-floor", "dom-overlay", "anchors"],
        ...(overlayEl ? { domOverlay: { root: overlayEl } } : {}),
      });
      this.xrSession = session;
      session.addEventListener("end", () => this._onXRSessionEnd());

      // Now the (possibly slow) model download is safe — the session is granted.
      if (!this.model) {
        const ok = await this.loadModel();
        if (!ok) {
          await session.end();
          return false;
        }
      }

      this.renderer = new WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
      this._tuneRenderer();
      this.renderer.xr.enabled = true;
      this.renderer.setSize(
        this.container.clientWidth || 1,
        this.container.clientHeight || 1,
      );
      // In immersive AR the XR compositor shows the camera + 3D; this canvas only
      // supplies the GL context and must NOT sit inside the DOM-overlay root (an
      // opaque canvas there would hide the AR view). Park it on <body>, hidden.
      this.renderer.domElement.style.cssText =
        "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;";
      document.body.appendChild(this.renderer.domElement);

      this.scene = new Scene();
      this.camera = new PerspectiveCamera(
        70,
        (this.container.clientWidth || 1) / (this.container.clientHeight || 1),
        0.01,
        50,
      );
      this._setupLighting();

      // placeGroup carries the heart at the chosen floor spot; it stays put in
      // world space while the user physically walks around it.
      this.placeGroup = new Group();
      this.placeGroup.visible = false;
      this.scene.add(this.placeGroup);
      this.placeGroup.add(this.model.userPivot);
      this.model.userPivot.visible = true;

      // floor reticle, shown until the user taps to place
      const ring = new RingGeometry(0.07, 0.09, 32).rotateX(-Math.PI / 2);
      this.reticle = new Mesh(ring, new MeshBasicMaterial({ color: 0xff5a4d }));
      this.reticle.matrixAutoUpdate = false;
      this.reticle.visible = false;
      this.scene.add(this.reticle);

      this.renderer.xr.setReferenceSpaceType("local");
      await this.renderer.xr.setSession(session);

      const viewerSpace = await session.requestReferenceSpace("viewer");
      this._hitTestSource = await session.requestHitTestSource({
        space: viewerSpace,
      });

      session.addEventListener("select", this._onXRSelect);

      // one-finger drag spins it, pinch resizes it (on the overlay DOM)
      this._bindGestures(overlayEl || this.container);

      this._placed = false;
      this._placing = true;
      this.renderer.setAnimationLoop(this._renderXR);
      this.cb.onStatus?.("ready-xr");
      this.cb.onXR?.({ placed: false });
      return true;
    } catch (err) {
      const e = err;
      const denied =
        e?.name === "NotAllowedError" || e?.name === "SecurityError";
      this.cb.onStatus?.(denied ? "xr-denied" : "xr-error", e?.message || String(e));
      return false;
    }
  }

  _renderXR(_time, frame) {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this._updateModel(dt);

    // Lift the heart so its base rests on the placed floor point.
    const halfH =
      (this.model.size.y * this.model.baseFit * this.userScale) / 2;
    this.model.userPivot.position.set(0, halfH, 0);

    if (this.cutOn) {
      this.model.userPivot.updateWorldMatrix(true, false);
      this._worldPlane
        .copy(this._localPlane)
        .applyMatrix4(this.model.userPivot.matrixWorld);
    }

    // While placing, follow the floor with the reticle.
    if (frame && this._hitTestSource && this._placing) {
      const refSpace = this.renderer.xr.getReferenceSpace();
      const hits = frame.getHitTestResults(this._hitTestSource);
      if (hits.length) {
        const pose = hits[0].getPose(refSpace);
        if (pose) {
          this.reticle.visible = true;
          this.reticle.matrix.fromArray(pose.transform.matrix);
        }
      } else {
        this.reticle.visible = false;
      }
    } else if (this.reticle) {
      this.reticle.visible = false;
    }

    this.cb.onLabels?.([]); // labels are disabled in world mode (v1)
    this._govern(dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Tap in the room → drop (or move) the heart at the reticle. */
  _onXRSelect() {
    if (this.mode !== "xr" || !this._placing || !this.reticle?.visible) return;
    this.placeGroup.position.setFromMatrixPosition(this.reticle.matrix);
    this.placeGroup.visible = true;
    this._placed = true;
    this._placing = false;
    this.reticle.visible = false;
    this.cb.onXR?.({ placed: true });
  }

  /** "Move" button: re-enter placing so the next tap relocates the heart. */
  startXRMove() {
    if (this.mode !== "xr") return;
    this._placing = true;
    this.cb.onXR?.({ placed: false });
  }

  /** Enlarge / shrink buttons (and a safety net for pinch). */
  nudgeScale(factor) {
    this.userScale = clamp(
      this.userScale * factor,
      this._scaleMin,
      this._scaleMax,
    );
  }

  async exitXR() {
    try {
      await this.xrSession?.end();
    } catch {
      /* ignore */
    }
  }

  _onXRSessionEnd() {
    this.xrSession = null;
    this._hitTestSource = null;
    this.renderer?.setAnimationLoop(null);
    this.cb.onStatus?.("xr-ended");
  }

  // ---------------------------------------------------------------- shared setup
  _tuneRenderer() {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); // cap at 2
    this.renderer.outputColorSpace = SRGBColorSpace; // (MindAR's build no-ops this)
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.localClippingEnabled = true;
  }

  _setupLighting() {
    this.pmrem = new PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    const key = new DirectionalLight(0xffffff, 2.2);
    key.position.set(-2, 3, 3); // upper left front
    this.scene.add(key);
  }

  _bindResize() {
    this._resize = () => {
      const w = this.container.clientWidth || 1;
      const h = this.container.clientHeight || 1;
      this.renderer.setSize(w, h);
      if (this.mode === "preview") {
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
    };
    this._ro = new ResizeObserver(this._resize);
    this._ro.observe(this.container);
  }

  _bindGestures(el) {
    this.detachGestures = attachGestures(el, {
      onRotate: (dx, dy) => {
        this.userRot.y += dx * ROT_SPEED;
        this.userRot.x = clamp(
          this.userRot.x + dy * ROT_SPEED * 0.6,
          -1.2,
          1.2,
        );
      },
      onPinchStart: () => {
        this._pinchStartScale = this.userScale;
      },
      onPinch: (ratio) => {
        this.userScale = clamp(
          this._pinchStartScale * ratio,
          this._scaleMin,
          this._scaleMax,
        );
      },
      onPan: (dx, dy) => {
        // Slide the heart in the anchor's plane: screen-right → +X,
        // screen-up → +Y. Clamped so it can't be flung off the target.
        this.userOffset.x = clamp(
          this.userOffset.x + dx * PAN_SPEED,
          -PAN_LIMIT,
          PAN_LIMIT,
        );
        this.userOffset.y = clamp(
          this.userOffset.y - dy * PAN_SPEED,
          -PAN_LIMIT,
          PAN_LIMIT,
        );
      },
      onDoubleTap: () => this.resetView(),
      onTap: (x, y) => this._tap(x, y),
    });
  }

  // --------------------------------------------------------------- render loop
  /** Beat / explode / flow / rotate / scale — shared by every mode's loop. */
  _updateModel(dt) {
    // Heartbeat + surge driving the blood flow (both sides pump together).
    this.model.mixer.update(dt);
    let surge = 1;
    if (this.beatOn && this.model.heartbeatAction) {
      const d = this.model.heartbeatAction.getClip().duration || 0.867;
      const phase = (this.model.heartbeatAction.time % d) / d;
      surge = 1 + 0.8 * Math.exp(-Math.pow((phase - 0.12) / 0.09, 2));
    }

    // Explode: smooth toward the slider, scrub the clip, shrink the fit, and
    // hide blood flow / see-through once pulled apart (spec §2/§3).
    this.explodeCurrent +=
      (this.explodeTarget - this.explodeCurrent) *
      Math.min(1, dt / EXPLODE_SMOOTH);
    if (this.model.explodeAction)
      this.model.explodeAction.time =
        this.explodeCurrent * 0.999 * this.model.explodeDuration;
    this.model.fitGroup.scale.setScalar(
      this.model.baseFit * (1 - 0.5 * this.explodeCurrent),
    );
    this._applyFlowState();
    if (this.flowOn && this._flowVisible) this.flow.update(dt, surge);

    // Gestures only ever touch userPivot: rotate + scale (shared). Position is
    // mode-specific and set by each loop after this.
    this.model.userPivot.rotation.set(this.userRot.x, this.userRot.y, 0);
    this.model.userPivot.scale.setScalar(this.userScale);
  }

  _render() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this._updateModel(dt);

    // Position (image-AR / preview): drag offset in the anchor plane + lift, so
    // the heart stays wherever you parked it as you walk around.
    const baseZ = this.keptOnScreen ? KEEP_Z : this.model.liftZ;
    this.model.userPivot.position.set(
      this.userOffset.x,
      this.userOffset.y,
      baseZ,
    );

    // Ease the heart toward the raw tracked pose (the anti-shake smoothing).
    if (this.mode === "ar" && !this.keptOnScreen) this._updateTracking(dt);

    // Cut plane follows the heart (local plane → world each frame — spec §5).
    if (this.cutOn) {
      this.model.userPivot.updateWorldMatrix(true, false); // refresh ancestors too
      this._worldPlane
        .copy(this._localPlane)
        .applyMatrix4(this.model.userPivot.matrixWorld);
    }

    // Tracking-loss fade (AR only).
    if (this.mode === "ar" && !this.keptOnScreen) this._updateFade(dt);

    // Labels → React store, every frame so they stay glued (spec §4).
    if (this.labelsOn && this._vis > 0.05 && this._contentVisible()) {
      const center = this.model.userPivot.getWorldPosition(new Vector3());
      const items = projectLabels(
        this.labelData,
        this.camera,
        this.renderer.domElement,
        center,
        {
          exploded: this.explodeCurrent,
          cut: this.cutOn,
          seeThrough: this._seeThrough,
        },
      );
      this.cb.onLabels?.(items);
    } else {
      this.cb.onLabels?.([]);
    }

    this._govern(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _applyFlowState() {
    const wantVisible = this.flowOn && this.explodeCurrent <= 0.05;
    const wantSeeThrough = wantVisible;
    if (wantVisible !== this._flowVisible) {
      this._flowVisible = wantVisible;
      this.flow.setEnabled(wantVisible);
    }
    if (wantSeeThrough !== this._seeThrough) {
      this._seeThrough = wantSeeThrough;
      this.model.setSeeThrough(wantSeeThrough);
    }
  }

  _contentVisible() {
    if (this.mode !== "ar" || this.keptOnScreen)
      return this.model.userPivot.visible;
    return (
      !!(this.trackGroup && this.trackGroup.visible) &&
      (this._tracked || this._lostAt)
    );
  }

  /** Ease trackGroup toward MindAR's raw pose (anchor.group.matrix). Freezing
   *  while lost lets the heart hold still, then fade (spec §7). */
  _updateTracking(dt) {
    if (!this.anchor || !this._tracked) return; // frozen at last pose when lost
    this.anchor.group.matrix.decompose(this._tPos, this._tQuat, this._tScl);

    const snap = () => {
      this.trackGroup.position.copy(this._tPos);
      this.trackGroup.quaternion.copy(this._tQuat);
      this.trackGroup.scale.copy(this._tScl);
      this._jumpSkips = 0;
    };

    if (this._snapNext) {
      snap();
      this._snapNext = false;
      return;
    }

    // As the figure leaves the frame, MindAR emits wildly wrong poses just before
    // it declares the target lost — easing toward those is what makes the heart
    // stutter and slide. Reject a pose that jumps implausibly far in one frame and
    // hold the last good one; if the big offset persists it's a real re-lock, so
    // accept it after a few frames.
    const maxJump = (this._tScl.length() || 0.6) * 0.75;
    const bigPos = this._tPos.distanceTo(this.trackGroup.position) > maxJump;
    const bigRot = this.trackGroup.quaternion.angleTo(this._tQuat) > 0.6; // ~34°
    if (bigPos || bigRot) {
      if (++this._jumpSkips < 8) return; // ignore this frame, hold still
      snap(); // persistent → treat as a genuine new position
      return;
    }
    this._jumpSkips = 0;

    const a = 1 - Math.exp(-dt / TRACK_TAU);
    this.trackGroup.position.lerp(this._tPos, a);
    this.trackGroup.quaternion.slerp(this._tQuat, a);
    this.trackGroup.scale.lerp(this._tScl, a);
  }

  // ------------------------------------------------------------- tracking fade
  _onFound() {
    this._tracked = true;
    this._lostAt = 0;
    this._visTarget = 1;
    this._snapNext = true; // jump to the new pose, then ease from there
    if (this.trackGroup) this.trackGroup.visible = true;
    this.cb.onTracking?.(true);
  }

  _onLost() {
    if (!this._tracked) return;
    this._tracked = false;
    this._lostAt = performance.now();
    this._jumpSkips = 0;
    this.cb.onTracking?.(false);
  }

  _updateFade(dt) {
    if (this.keptOnScreen) {
      this._visTarget = 1;
    } else if (!this._tracked && this._lostAt) {
      // Hold in place for 2s (trackGroup is frozen at its last pose), then fade.
      if (performance.now() - this._lostAt > HOLD_MS) this._visTarget = 0;
    }
    if (Math.abs(this._vis - this._visTarget) > 0.002) {
      this._vis +=
        (this._visTarget - this._vis) * Math.min(1, (dt * 1000) / FADE_MS);
      for (const m of this.model.materials) {
        m.transparent = true;
        m.opacity = this._seeThrough ? Math.min(0.35, this._vis) : this._vis;
      }
      if (this.flow)
        this.flow.group.visible = this._flowVisible && this._vis > 0.05;
    }
    if (this.trackGroup)
      this.trackGroup.visible = this._vis > 0.01 || this._tracked;
  }

  // ------------------------------------------------------------- perf governor
  _govern(dt) {
    if (this._lowPerf) return;
    this._fpsSamples.push(1 / Math.max(dt, 1e-3));
    if (this._fpsSamples.length > 60) this._fpsSamples.shift();
    const avg =
      this._fpsSamples.reduce((a, b) => a + b, 0) / this._fpsSamples.length;
    const now = performance.now();
    if (avg < 25) {
      if (!this._belowSince) this._belowSince = now;
      else if (now - this._belowSince > 3000) {
        this._lowPerf = true;
        this.renderer.setPixelRatio(1);
        this.model.setLowPerf();
      }
    } else {
      this._belowSince = 0;
    }
  }

  // --------------------------------------------------------------- public API
  setBeat(on) {
    this.beatOn = on;
    this._applyBeat();
  }
  _applyBeat() {
    const a = this.model?.heartbeatAction;
    if (!a) return;
    if (this.beatOn) {
      a.paused = false;
      if (!a.isRunning()) a.play();
    } else a.paused = true;
  }
  setFlow(on) {
    this.flowOn = on;
  }
  setFlowSpeed(mul) {
    this.flow?.setSpeed(mul);
  }
  setLabels(on) {
    this.labelsOn = on;
    if (!on) this.cb.onLabels?.([]);
  }
  setExplode(t) {
    this.explodeTarget = clamp(t, 0, 1);
  }
  setCut(on) {
    this.cutOn = on;
    this.model.setCutMaterial(on);
    if (on) {
      this._updateCutPlane();
      this.model.setClipPlane(this._worldPlane);
    } else this.model.setClipPlane(null);
  }
  setCutPos(t) {
    this._cutT = clamp(t, 0, 1);
    this._updateCutPlane();
  }
  _updateCutPlane() {
    const halfZ = (this.model.size.z * this.model.baseFit) / 2 + 0.1;
    this._localPlane.constant = (this._cutT - 0.5) * 2 * halfZ;
  }

  /** "Keep on screen": detach from the tracked page, park in front of camera. */
  setKeptOnScreen(on) {
    if (this.mode !== "ar" || on === this.keptOnScreen) return;
    this.keptOnScreen = on;
    const p = this.model.userPivot;
    if (on) {
      this.trackGroup.remove(p);
      this.scene.add(p);
      p.position.set(0, 0, KEEP_Z);
      p.visible = true;
      this._vis = 1;
      this._visTarget = 1;
      for (const m of this.model.materials)
        m.opacity = this._seeThrough ? 0.35 : 1;
    } else {
      this.scene.remove(p);
      this.trackGroup.add(p);
      p.position.set(0, 0, this.model.liftZ);
      p.visible = true;
      this._snapNext = true; // re-lock cleanly to the page
    }
  }

  resetView() {
    this.userRot.x = 0;
    this.userRot.y = 0;
    this.userScale = this.mode === "xr" ? XR_START_SCALE : 1;
    this.userOffset.x = 0;
    this.userOffset.y = 0;
    this.cb.onReset?.("view");
  }

  resetAll() {
    this.resetView();
    this.explodeTarget = 0;
    this.beatOn = true;
    this._applyBeat();
    this.flowOn = false;
    this.labelsOn = true;
    if (this.cutOn) this.setCut(false);
    if (this.keptOnScreen) this.setKeptOnScreen(false);
    this.model.highlight(null);
    this.cb.onReset?.("all");
    this.cb.onSelect?.(null);
  }

  selectMesh(name) {
    this.model.highlight(name);
    const l =
      this.labelData.find((d) => d.mesh.name === name) ||
      this.labelData.find((d) => d.name === name);
    this.cb.onSelect?.(l ? { name: l.name, text: l.text } : null);
  }

  _tap(x, y) {
    if (this.mode === "xr") return; // placement/relocate is handled by XR select
    const name = pickMeshAt(
      x,
      y,
      this.raycaster,
      this.camera,
      this.renderer.domElement,
      this.model.scene,
      this.model.meshesByName,
    );
    if (name) this.selectMesh(name);
    else {
      this.model.highlight(null);
      this.cb.onSelect?.(null);
    }
  }

  // ------------------------------------------------------------------- dispose
  stop() {
    this.renderer?.setAnimationLoop(null);
    this.detachGestures?.();
    this._ro?.disconnect();

    if (this.mindar) {
      try {
        this.mindar.stop();
      } catch {
        /* ignore */
      } // stops camera + processing
      this.mindar = null;
    }
    if (this.xrSession) {
      try {
        this.xrSession.end();
      } catch {
        /* ignore */
      } // closes the immersive session + camera
      this.xrSession = null;
    }
    this._hitTestSource = null;
    this.reticle = null;
    this.placeGroup = null;
    this.flow?.dispose();
    this.model?.dispose();
    if (this.scene) this.scene.environment = null;
    this.envRT?.dispose();
    this.pmrem?.dispose();
    this.renderer?.dispose();
    const canvas = this.renderer?.domElement;
    if (canvas?.parentNode) canvas.parentNode.removeChild(canvas);
    this.renderer = null;
    this.scene = null;
    this.model = null;
    this.flow = null;
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
