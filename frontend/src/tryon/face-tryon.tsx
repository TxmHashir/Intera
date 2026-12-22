
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { useEffect, useRef, useState } from "react";

import {
  CalibrationPanel,
  ProductBar,
  useProductImages,
  useTryOnCalibration,
} from "./calibration";
import { Glasses3D } from "./glasses3d";
import type { TryOnProduct } from "./types";

/**
 * Face-anchored virtual try-on — 2D image overlay.
 *
 * A webcam feed is shown selfie-style with a transparent 2D <canvas> of the same
 * size on top. MediaPipe's FaceLandmarker (Tasks Vision, VIDEO mode) tracks one
 * face every frame; the selected product — a flat transparent PNG — is drawn onto
 * the canvas anchored to face landmarks, scaled and rotated to fit.
 *
 * This is deliberately 2D: glasses, earrings and necklaces are all flat images
 * drawn with the Canvas 2D API (drawImage). There is no Three.js / WebGL / 3D
 * model here — it is a separate, simpler capability from the "place in room"
 * model-viewer AR on the public product page.
 *
 * SECURE CONTEXT: getUserMedia only works over HTTPS or on localhost. On a phone
 * this page must be served over https (Vercel, or ngrok in development) — a plain
 * http LAN address will have the camera silently blocked by the browser. This is
 * the same requirement as the room AR.
 */

// ---------------------------------------------------------------------------
// Product catalogue
//
// The live catalogue comes from the `wearables` table (see /dashboard/wearables
// and lib/wearables.ts) and is passed in as the `products` prop. Every asset is
// a flat, transparent PNG.
//
// IMAGES MUST HAVE TRANSPARENT BACKGROUNDS. Background removal is a separate
// upstream step — the shop uploads a clean cut-out PNG, or we auto-remove it
// before storage. A product shot on a white backdrop will draw an opaque box
// over the face.
//
// The samples below are the fallback shown on a fresh account with no items yet,
// so the page still demonstrates itself. They have no dbId, so their calibration
// can only be copied, not saved.
// ---------------------------------------------------------------------------

const SAMPLE_PRODUCTS: TryOnProduct[] = [
  // Rendered from the MOSCOT ZEV 3D model (gold): real geometry, clear lenses,
  // front-on with the temples hidden — see public/tryon/moscot-zev-gold.png.
  { id: "glasses-moscot-zev", name: "MOSCOT Zev · gold", type: "glasses", assetUrl: "/tryon/moscot-zev-gold.glb" },
  { id: "glasses-classic", name: "Classic frames", type: "glasses", assetUrl: "/tryon/glasses.png" },
  { id: "earrings-drop", name: "Drop earrings", type: "earrings", assetUrl: "/tryon/earring.png" },
  { id: "necklace-pendant", name: "Pendant necklace", type: "necklace", assetUrl: "/tryon/necklace.png" },
];

// ---------------------------------------------------------------------------
// Face landmark indices (MediaPipe FaceLandmarker, 478-point mesh).
//
// The eye-corner pair is exact and stable and is what the glasses key off. The
// ear and chin indices are approximate anchor regions — hence the per-product
// offset/scale knobs above. To recalibrate: turn on the debug dots and pick the
// index that sits where the jewellery should hang.
// ---------------------------------------------------------------------------
const LM = {
  EYE_OUTER_L: 33, // outer corner, one eye
  EYE_OUTER_R: 263, // outer corner, other eye
  NOSE_TIP: 1, // nose tip — used to estimate how far the head is turned (yaw)
  FOREHEAD_TOP: 10, // top-centre of the forehead — with CHIN gives head length
  EAR_L: 234, // left face edge, by the ear — with EAR_R gives head width
  EAR_R: 454, // right face edge, by the ear
  CHIN: 152, // bottom of the chin
  // Iris edges (the 478-point model includes irises). The human iris is a
  // near-constant ~11.7 mm across regardless of head size, which makes it a
  // built-in ruler for converting pixels to real centimetres.
  IRIS_A_L: 469,
  IRIS_A_R: 471,
  IRIS_B_L: 474,
  IRIS_B_R: 476,
  // Iris centres and the top/bottom of each iris (vertical diameters are not
  // foreshortened when the head turns sideways).
  IRIS_C_L: 468,
  IRIS_C_R: 473,
  IRIS_A_T: 470,
  IRIS_A_B: 472,
  IRIS_B_T: 475,
  IRIS_B_B: 477,
} as const;

const IRIS_DIAMETER_MM = 11.7;

// The landmarks the overlays actually read. Only these are smoothed each frame.
const TRACKED_INDICES = [
  LM.EYE_OUTER_L,
  LM.EYE_OUTER_R,
  LM.NOSE_TIP,
  LM.FOREHEAD_TOP,
  LM.EAR_L,
  LM.EAR_R,
  LM.CHIN,
  LM.IRIS_A_L,
  LM.IRIS_A_R,
  LM.IRIS_B_L,
  LM.IRIS_B_R,
  LM.IRIS_C_L,
  LM.IRIS_C_R,
  LM.IRIS_A_T,
  LM.IRIS_A_B,
  LM.IRIS_B_T,
  LM.IRIS_B_B,
] as const;

// Exponential-smoothing factor for landmark positions: new = old + α(raw − old).
// Lower is smoother but laggier; 0.4 kills the visible jitter while staying
// responsive enough that the overlay does not feel like it drags behind the face.
const SMOOTHING = 0.4;

// How long a momentary detection drop is tolerated before the overlay is hidden.
// MediaPipe misses the odd frame (blink, motion blur); holding the last good
// pose for a breath stops the product from flickering off and back on.
const FACE_HOLD_MS = 400;

/** A smoothed landmark in normalised [0,1] image space. */
type SmoothPoint = { x: number; y: number; z: number };

/** A product drawn as a real 3D model rather than a flat image. */
const is3D = (url: string) => /\.glb(\?|$)/i.test(url);

// Debug markers so the landmark mapping can be eyeballed. If these dots sit on
// your eye-corners / ears / chin, tracking is right and only size+offset need
// tuning.
const DEBUG_DOTS: { idx: number; color: string }[] = [
  { idx: LM.EYE_OUTER_L, color: "#ff4d4d" },
  { idx: LM.EYE_OUTER_R, color: "#ff4d4d" },
  { idx: LM.EAR_L, color: "#4da6ff" },
  { idx: LM.EAR_R, color: "#4da6ff" },
  { idx: LM.FOREHEAD_TOP, color: "#ffd24d" },
  { idx: LM.CHIN, color: "#ffd24d" },
];

type Status = "loading" | "ready" | "denied" | "error";

export default function FaceTryOn({ products }: { products: TryOnProduct[] }) {
  // Real catalogue when the shop has added items; otherwise the built-in samples
  // so the page still demonstrates itself on a fresh account.
  const catalog = products.length > 0 ? products : SAMPLE_PRODUCTS;
  const usingSamples = products.length === 0;

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  // Smoothed landmark positions (normalised) plus whether a face is currently
  // considered present. The draw loop reads these rather than raw detections, so
  // the overlay is steady and survives the odd dropped frame.
  const smoothedRef = useRef<Map<number, SmoothPoint>>(new Map());
  const facePresentRef = useRef(false);
  // Latest face measurement in cm, written by the draw loop every frame and
  // copied into state a couple of times a second for display (never per frame).
  const measureRef = useRef<{ widthCm: number; lengthCm: number } | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);

  const [status, setStatus] = useState<Status>("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [aspect, setAspect] = useState(4 / 3);
  const [faceVisible, setFaceVisible] = useState(false);
  const [measure, setMeasure] = useState<{ widthCm: number; lengthCm: number } | null>(null);
  const api = useTryOnCalibration(catalog);
  const { renderStateRef } = api;
  const imagesRef = useProductImages(catalog);

  // Camera + model + the detect/draw loop. Set up once.
  useEffect(() => {
    let cancelled = false;
    const smoothed = smoothedRef.current;
    let lastTs = -1;
    let lastFaceTs = -Infinity;
    let lastMeasureUi = 0;
    // 3D glasses for this camera session, by URL; pixels-per-mm from the iris,
    // learned while the head faces the camera and held while it turns.
    const glasses3d = new Map<string, Glasses3D | "loading" | "error">();
    let pxPerMm = 0;
    let frameNo = 0;
    const ambientCanvas = Object.assign(document.createElement("canvas"), { width: 32, height: 18 });
    let ambient: [number, number, number] = [170, 170, 170];

    // ----- drawing -------------------------------------------------------
    function draw(ctx: CanvasRenderingContext2D, W: number, H: number) {
      ctx.clearRect(0, 0, W, H);
      if (!facePresentRef.current) return;
      const smoothed = smoothedRef.current;
      if (smoothed.size === 0) return;

      // Selfie mirroring: the video is CSS-flipped (scaleX(-1)); mirror the x
      // coordinate here so the overlay lands on the mirrored face. This is THE
      // fix for the head-turn-goes-backwards bug — position AND the rotation
      // angle are computed in this mirrored space, so a head tilt rotates the
      // product the same way it visibly tilts. Reads the *smoothed* landmarks,
      // so the overlay glides instead of shaking.
      const sx = (i: number) => (1 - (smoothed.get(i)?.x ?? 0)) * W;
      const sy = (i: number) => (smoothed.get(i)?.y ?? 0) * H;

      const { product, current: cal } = renderStateRef.current;
      const scale = cal.scale;
      const img = imagesRef.current.get(product.assetUrl);
      const ready = img && img.complete && img.naturalWidth > 0;

      // Eye-corner line: drives both the size and the head-roll angle every type
      // shares, so jewellery tilts with the head just like the glasses do.
      //
      // After the selfie mirror, landmark 33 lands on the RIGHT of the canvas and
      // 263 on the LEFT (MediaPipe numbers them from the subject's anatomy, which
      // the mirror flips). The roll angle must be measured screen-left → screen-
      // right, i.e. from 263 to 33; measuring 33 → 263 gives ~180° for a level
      // head and rotates every overlay upside-down.
      const lx = sx(LM.EYE_OUTER_L), ly = sy(LM.EYE_OUTER_L); // 33 → screen right
      const rx = sx(LM.EYE_OUTER_R), ry = sy(LM.EYE_OUTER_R); // 263 → screen left
      const eyeSpan = Math.hypot(rx - lx, ry - ly);
      const rollAngle = Math.atan2(ly - ry, lx - rx);

      // Head measurements, in canvas pixels, taken fresh every frame:
      //   width  = ear-edge to ear-edge (234 ↔ 454)
      //   length = forehead top to chin (10 ↔ 152)
      // Every accessory is sized from these, so it fits a narrow face, a broad
      // face, a long face or a short one without hand calibration — and keeps
      // fitting as the person moves nearer or further from the camera. The
      // per-product `scale` slider still multiplies on top for fine-tuning.
      const headWidth = Math.hypot(sx(LM.EAR_L) - sx(LM.EAR_R), sy(LM.EAR_L) - sy(LM.EAR_R));
      const headLength = Math.hypot(
        sx(LM.FOREHEAD_TOP) - sx(LM.CHIN),
        sy(LM.FOREHEAD_TOP) - sy(LM.CHIN),
      );

      // Real-world size: average the two iris diameters (px) and scale by the
      // known ~11.7 mm iris to get millimetres per pixel.
      const irisPx =
        (Math.hypot(sx(LM.IRIS_A_L) - sx(LM.IRIS_A_R), sy(LM.IRIS_A_L) - sy(LM.IRIS_A_R)) +
          Math.hypot(sx(LM.IRIS_B_L) - sx(LM.IRIS_B_R), sy(LM.IRIS_B_L) - sy(LM.IRIS_B_R))) /
        2;
      if (irisPx > 1) {
        const mmPerPx = IRIS_DIAMETER_MM / irisPx;
        measureRef.current = {
          widthCm: (headWidth * mmPerPx) / 10,
          lengthCm: (headLength * mmPerPx) / 10,
        };
      }

      // Yaw estimate: how much nearer the nose tip sits to one eye corner than
      // the other. ~0 is front-on; larger means the head has turned. A flat
      // image can't show a turned face, so glasses fade out as this grows rather
      // than sitting wrongly across a profile.
      const nx = sx(LM.NOSE_TIP), ny = sy(LM.NOSE_TIP);
      const dL = Math.hypot(nx - lx, ny - ly);
      const dR = Math.hypot(nx - rx, ny - ry);
      const yawSkew = Math.abs(dL - dR) / (dL + dR + 1e-6);
      const frontness = Math.min(1, Math.max(0, (0.4 - yawSkew) / 0.26));
      const glassesAlpha = 0.15 + 0.85 * frontness;

      // ---- Real 3D glasses: stay on through head turns, true size, occluded
      if (product.type === "glasses" && is3D(product.assetUrl)) {
        let g3 = glasses3d.get(product.assetUrl);
        if (!g3) {
          glasses3d.set(product.assetUrl, "loading");
          Glasses3D.load(product.assetUrl, W, H)
            .then((g) => (cancelled ? g.dispose() : glasses3d.set(product.assetUrl, g)))
            .catch(() => glasses3d.set(product.assetUrl, "error"));
          g3 = "loading";
        }
        // Scale: iris ≈ 11.7 mm. Use the vertical diameters (unaffected by a
        // head turn) and only learn while facing the camera; hold otherwise.
        const irisV =
          (Math.hypot(sx(LM.IRIS_A_T) - sx(LM.IRIS_A_B), sy(LM.IRIS_A_T) - sy(LM.IRIS_A_B)) +
            Math.hypot(sx(LM.IRIS_B_T) - sx(LM.IRIS_B_B), sy(LM.IRIS_B_T) - sy(LM.IRIS_B_B))) /
          2;
        const measured = (irisPx + irisV) / 2 / IRIS_DIAMETER_MM;
        if (measured > 0 && (pxPerMm === 0 || yawSkew < 0.12)) {
          pxPerMm = pxPerMm === 0 ? measured : pxPerMm + (measured - pxPerMm) * 0.06;
        }
        if (typeof g3 === "object") {
          const P = (i: number) => ({ x: sx(i), y: -sy(i), z: -(smoothed.get(i)?.z ?? 0) * W });
          const [eL, eR] = sx(LM.EYE_OUTER_L) <= sx(LM.EYE_OUTER_R) ? [LM.EYE_OUTER_L, LM.EYE_OUTER_R] : [LM.EYE_OUTER_R, LM.EYE_OUTER_L];
          const [cL, cR] = sx(LM.EAR_L) <= sx(LM.EAR_R) ? [LM.EAR_L, LM.EAR_R] : [LM.EAR_R, LM.EAR_L];
          const iL = P(LM.IRIS_C_L), iR = P(LM.IRIS_C_R);
          // Room light, sampled a couple of times a second.
          if (frameNo++ % 15 === 0 && videoRef.current) {
            const actx = ambientCanvas.getContext("2d", { willReadFrequently: true })!;
            actx.drawImage(videoRef.current, 0, 0, 32, 18);
            const d = actx.getImageData(0, 0, 32, 18).data;
            let r = 0, gg = 0, b = 0;
            for (let i = 0; i < d.length; i += 4) {
              r += d[i];
              gg += d[i + 1];
              b += d[i + 2];
            }
            const n = d.length / 4;
            ambient = [r / n, gg / n, b / n];
            g3.setAmbient(ambient);
          }
          g3.update(
            {
              eyeL: P(eL),
              eyeR: P(eR),
              forehead: P(LM.FOREHEAD_TOP),
              chin: P(LM.CHIN),
              irisMid: { x: (iL.x + iR.x) / 2, y: (iL.y + iR.y) / 2, z: (iL.z + iR.z) / 2 },
              cheekL: P(cL),
              cheekR: P(cR),
              pxPerMm: pxPerMm || eyeSpan / 95,
            },
            cal,
          );
          g3.render();
          // A soft contact shadow under the frame — the cue that it is resting
          // on the face rather than floating over the video.
          if ("filter" in ctx) {
            const ppm = pxPerMm || eyeSpan / 95;
            ctx.save();
            ctx.filter = `blur(${Math.max(2, ppm * 1.4)}px) brightness(0)`;
            ctx.globalAlpha = 0.22;
            ctx.drawImage(g3.canvas, ppm * 0.6, ppm * 2.4, W, H);
            ctx.restore();
          }
          ctx.drawImage(g3.canvas, 0, 0, W, H);
        }
      }

      if (ready) {
        const imgAspect = img.naturalWidth / img.naturalHeight;

        if (product.type === "glasses" && is3D(product.assetUrl)) {
          // handled below (needs no image)
        } else if (product.type === "glasses") {
          // Frames span slightly less than the full head width (they sit inside
          // the temples). Sized off head width rather than eye span so a wide
          // face gets wide frames even when the eyes are close-set.
          const w = headWidth * 0.95 * scale;
          const h = w / imgAspect;
          const ox = (cal.offsetX ?? 0) * eyeSpan;
          const oy = (cal.offsetY ?? 0) * eyeSpan;
          ctx.save();
          ctx.globalAlpha = glassesAlpha;
          ctx.translate((lx + rx) / 2 + ox, (ly + ry) / 2 + oy);
          ctx.rotate(rollAngle);
          ctx.drawImage(img, -w / 2, -h / 2, w, h);
          ctx.restore();
        } else if (product.type === "earrings") {
          // Drawn twice, hanging from each ear-edge landmark and rolling with
          // the head. Drop length is a fraction of head LENGTH, so a long face
          // gets a longer earring; the lobe sits a little below the ear-edge
          // landmark, so the anchor is pushed down by a fraction of it too.
          // Tune with offsetY (how low) and offsetX (in/out).
          const h = headLength * 0.24 * scale;
          const w = h * imgAspect;
          const ox = (cal.offsetX ?? 0) * headWidth;
          const oy = (cal.offsetY ?? 0) * headLength;
          const lobeDrop = headLength * 0.12;
          const drawAt = (cx: number, cy: number) => {
            ctx.save();
            ctx.translate(cx + ox, cy + lobeDrop + oy);
            ctx.rotate(rollAngle);
            // Hangs from the lobe: top of the image at the anchor, dropping down.
            ctx.drawImage(img, -w / 2, 0, w, h);
            ctx.restore();
          };
          drawAt(sx(LM.EAR_L), sy(LM.EAR_L));
          drawAt(sx(LM.EAR_R), sy(LM.EAR_R));
        } else {
          // Necklace: width from head WIDTH (the neck and collarbones scale
          // with it), dropped below the chin by a fraction of head LENGTH so it
          // lands on the collarbone rather than the jaw. Rolls with the head.
          const w = headWidth * 1.6 * scale;
          const h = w / imgAspect;
          const ox = (cal.offsetX ?? 0) * headWidth;
          const oy = (cal.offsetY ?? 0) * headLength;
          const neckDrop = headLength * 0.18;
          ctx.save();
          ctx.translate(sx(LM.CHIN) + ox, sy(LM.CHIN) + neckDrop + oy);
          ctx.rotate(rollAngle);
          ctx.drawImage(img, -w / 2, 0, w, h);
          ctx.restore();
        }
      }

      if (renderStateRef.current.debug) {
        const r = Math.max(3, W * 0.006);
        for (const dot of DEBUG_DOTS) {
          ctx.beginPath();
          ctx.arc(sx(dot.idx), sy(dot.idx), r, 0, Math.PI * 2);
          ctx.fillStyle = dot.color;
          ctx.fill();
        }
      }
    }

    // ----- setup ---------------------------------------------------------
    async function start() {
      try {
        // WASM runtime from jsDelivr; the model itself from /public/models so
        // runtime detection does not depend on Google's CDN.
        const fileset = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm",
        );
        const landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: "/models/face_landmarker.task",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numFaces: 1,
        });
        if (cancelled) {
          landmarker.close();
          return;
        }
        faceLandmarkerRef.current = landmarker;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;

        const vw = video.videoWidth || 1280;
        const vh = video.videoHeight || 720;
        const canvas = canvasRef.current;
        if (canvas) {
          // Backing store matches the camera resolution; CSS scales it to fit.
          canvas.width = vw;
          canvas.height = vh;
        }
        setAspect(vw / vh);
        setStatus("ready");

        const tick = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          const lm = faceLandmarkerRef.current;
          if (v && c && lm && v.readyState >= 2) {
            const ts = performance.now();
            if (ts > lastTs) {
              lastTs = ts;
              const result = lm.detectForVideo(v, ts);
              const face = result.faceLandmarks?.[0];
              if (face) {
                lastFaceTs = ts;
                // Exponentially smooth each tracked landmark toward its new
                // reading — this is what removes the frame-to-frame jitter.
                const map = smoothedRef.current;
                for (const idx of TRACKED_INDICES) {
                  const p = face[idx];
                  if (!p) continue;
                  const prev = map.get(idx);
                  if (prev) {
                    prev.x += SMOOTHING * (p.x - prev.x);
                    prev.y += SMOOTHING * (p.y - prev.y);
                    prev.z += SMOOTHING * (p.z - prev.z);
                  } else {
                    map.set(idx, { x: p.x, y: p.y, z: p.z });
                  }
                }
                if (!facePresentRef.current) {
                  facePresentRef.current = true;
                  setFaceVisible(true);
                }
              } else if (facePresentRef.current && ts - lastFaceTs > FACE_HOLD_MS) {
                // Only give up after the hold window, so a blink or a blurred
                // frame does not make the product flicker off and back on.
                facePresentRef.current = false;
                smoothedRef.current.clear();
                setFaceVisible(false);
              }
            }
            const ctx = c.getContext("2d");
            if (ctx) draw(ctx, c.width, c.height);

            // Push the measurement to the UI at ~2 Hz — enough to read, cheap
            // enough not to re-render the page every frame.
            if (ts - lastMeasureUi > 500) {
              lastMeasureUi = ts;
              const m = facePresentRef.current ? measureRef.current : null;
              setMeasure(m ? { widthCm: m.widthCm, lengthCm: m.lengthCm } : null);
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        if (cancelled) return;
        const e = err as DOMException;
        if (e?.name === "NotAllowedError" || e?.name === "SecurityError") {
          setStatus("denied");
        } else {
          setErrorMsg(e?.message || "Could not start the camera.");
          setStatus("error");
        }
      }
    }

    start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      faceLandmarkerRef.current?.close();
      faceLandmarkerRef.current = null;
      smoothed.clear();
      facePresentRef.current = false;
      measureRef.current = null;
      for (const g of glasses3d.values()) if (typeof g === "object") g.dispose();
    };
  }, [imagesRef, renderStateRef]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">

      {/* Stage: mirrored video with the transparent 2D canvas on top. The box
          aspect matches the camera stream so landmark coordinates map exactly
          onto the picture. */}
      <div
        className="relative w-full overflow-hidden rounded-2xl border border-line bg-panel"
        style={{ aspectRatio: aspect }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover"
          style={{ transform: "scaleX(-1)" }}
        />
        {/* Not CSS-mirrored: the x coordinates are flipped in code instead. */}
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

        {status !== "ready" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            {status === "loading" ? (
              <p className="animate-pulse-slow font-mono text-[11px] tracking-[0.18em] text-faint uppercase">
                Loading face model…
              </p>
            ) : null}
            {status === "denied" ? (
              <>
                <p className="text-sm text-paper">Camera access was blocked.</p>
                <p className="max-w-xs text-xs text-muted">
                  Allow camera access for this site and reload. On a phone the page must be opened over https.
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="rounded-lg border border-line-bright bg-raised px-4 py-2 text-sm text-paper"
                >
                  Reload
                </button>
              </>
            ) : null}
            {status === "error" ? (
              <>
                <p className="text-sm text-paper">The camera could not start.</p>
                <p className="max-w-xs text-xs text-muted">{errorMsg}</p>
              </>
            ) : null}
          </div>
        ) : null}

        {/* Live face measurement. Approximate: derived from the ~11.7 mm iris,
            so accuracy is roughly ±10% and best when facing the camera. */}
        {status === "ready" && faceVisible && measure ? (
          <div className="pointer-events-none absolute top-3 left-3">
            <span className="rounded-full bg-dark/70 px-3 py-1.5 font-mono text-[10px] tracking-[0.08em] text-ink/90 backdrop-blur">
              Face {measure.widthCm.toFixed(1)} × {measure.lengthCm.toFixed(1)} cm
            </span>
          </div>
        ) : null}

        {status === "ready" && !faceVisible ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <span className="rounded-full bg-dark/70 px-3 py-1.5 font-mono text-[10px] tracking-[0.14em] text-ink/80 uppercase backdrop-blur">
              Look at the camera
            </span>
          </div>
        ) : null}
      </div>

      <ProductBar catalog={catalog} api={api} />
      <CalibrationPanel api={api} usingSamples={usingSamples} />
    </div>
  );
}
