import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { canonicalJoint, type JointName, TOP_SKELETON } from "./joints";

/**
 * A real 3D garment (.glb) driven by MediaPipe Pose's 3D body points.
 *
 * - Orientation (turning, leaning, twisting) comes from the pose WORLD
 *   landmarks, so the garment turns in depth with real 3D lighting.
 * - Garments arrive unrigged and are auto-rigged on load from their shape:
 *     tops    → torso + two arm bones (sleeves) + a hem bone
 *     bottoms → pelvis + thigh/shin bones per leg; skirts (no leg split) get a
 *               hem bone instead
 * - Fabric moves: sleeves and hems are driven by damped springs, so they lag,
 *   swing and settle when the wearer moves instead of snapping rigidly.
 * - Rendered at half resolution into its own WebGL canvas; the caller pushes
 *   it through SceneRealism (body-part mask, room light, softness).
 *
 * Model convention: front faces +Z, up is +Y, width along X — the glTF default
 * and what Blender exports with "+Y up".
 */

export type V3 = { x: number; y: number; z: number };
type V2 = { x: number; y: number };
export type GarmentKind = "top" | "bottom";

export interface TopPose {
  /** Shoulders on screen, ordered screen-left / screen-right (px). */
  sL: V2;
  sR: V2;
  /** Same joints in metres, camera-aligned (x right, y up, z toward camera),
   *  mirrored with the video. */
  wsL: V3;
  wsR: V3;
  whMid?: V3;
  /** Elbows of the screen-left / screen-right arm, when visible. */
  weL?: V3;
  weR?: V3;
  /** Wrists of the screen-left / screen-right arm, when visible. */
  wwL?: V3;
  wwR?: V3;
  /** Middle of the ears, when both are visible. */
  head?: V3;
  /** The same joints on screen (px), when visible. Directions in the image
   *  plane come from here, so the garment lines up with the body in the
   *  picture; the 3D pose only adds depth. */
  screen?: { eL?: V2; eR?: V2; wL?: V2; wR?: V2; head?: V2 };
}

export interface BottomPose {
  /** Hips on screen, ordered screen-left / screen-right (px). */
  hL: V2;
  hR: V2;
  whL: V3;
  whR: V3;
  wsMid?: V3;
  /** Knees / ankles of the screen-left / screen-right leg, when visible. */
  wkL?: V3;
  wkR?: V3;
  waL?: V3;
  waR?: V3;
}

type Calib = {
  scale: number;
  offsetX: number;
  offsetY: number;
  /** From the body scan: silhouette chest ÷ shoulder-joint width, and
   *  silhouette hips ÷ hip-joint width. Absent → typical proportions. */
  chestRatio?: number;
  hipRatio?: number;
};

const v = (p: V3) => new THREE.Vector3(p.x, p.y, p.z);
// Parts that are the mannequin/avatar a garment was modelled on, not the garment.
const MANNEQUIN = /(avatar|mannequin|wearer|human|genesis|dummy|figure|skin_?mat|body_?mesh)/i;
const DOWN = new THREE.Vector3(0, -1, 0);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A rotational spring: the bone is pulled toward a target orientation with
 * stiffness k and damping c, can be kicked by an angular impulse, and so
 * overshoots and settles like fabric rather than snapping.
 */
class QuatSpring {
  q = new THREE.Quaternion();
  private w = new THREE.Vector3();
  constructor(
    private k: number,
    private c: number,
    private maxAngle = 0.9,
  ) {}
  step(target: THREE.Quaternion, dt: number, impulse?: THREE.Vector3) {
    const d = target.clone().multiply(this.q.clone().invert());
    if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
    const angle = 2 * Math.acos(Math.min(1, d.w));
    const s = Math.sqrt(Math.max(0, 1 - d.w * d.w));
    const err = s < 1e-6 ? new THREE.Vector3() : new THREE.Vector3(d.x / s, d.y / s, d.z / s).multiplyScalar(angle);
    const acc = err.multiplyScalar(this.k).sub(this.w.clone().multiplyScalar(this.c));
    if (impulse) acc.add(impulse);
    this.w.addScaledVector(acc, dt);
    const ang = this.w.length() * dt;
    if (ang > 1e-7) {
      this.q.premultiply(new THREE.Quaternion().setFromAxisAngle(this.w.clone().normalize(), ang));
    }
    // Keep it within a sensible swing of the target.
    const off = target.clone().invert().multiply(this.q.clone());
    const offAngle = 2 * Math.acos(Math.min(1, Math.abs(off.w)));
    if (offAngle > this.maxAngle) this.q.copy(target).slerp(this.q, this.maxAngle / offAngle);
    return this.q;
  }
}

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export class Garment3D {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.OrthographicCamera;
  private group = new THREE.Group();
  private kind: GarmentKind = "top";
  private bones: Record<string, THREE.Bone> = {};
  private springs: Record<string, QuatSpring> = {};
  private rest: Record<string, THREE.Vector3> = {};
  private dims = { half: 0.1, yJoint: 0, yMin: 0, yMax: 1, legX: 0.1, yHip: 0, yKnee: 0, hasLegs: false };
  // Skeleton-rigged tops: shoulder-joint span and shoulder→pelvis length of the
  // mannequin the garment was simulated on (model units).
  private skel = false;
  private span = 1;
  private torsoLen = 1;
  // Invisible stand-ins for the wearer's head (and neck), drawn first into the
  // depth buffer only: whatever part of the garment is behind them — a hood's
  // back and inside, the back of a collar — is hidden, as on a real person.
  private head?: THREE.Group;
  private headRest = new THREE.Vector3();
  private headAt?: THREE.Vector3;
  private headUnit = 1;
  // Sleeve segment lengths (shoulder→elbow, elbow→wrist) in garment units.
  private segLen: Record<string, number> = {};
  // Body motion, for the springs: last anchor position (m) and velocity.
  private lastT = -1;
  private lastPos: THREE.Vector3 | null = null;
  private lastVel = new THREE.Vector3();

  private constructor(W: number, H: number) {
    this.canvas = document.createElement("canvas");
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(Math.round(W / 2), Math.round(H / 2), false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    // Pixel-space orthographic camera: x right, y up (screen y is negated).
    this.camera = new THREE.OrthographicCamera(0, W, 0, -H, -10000, 10000);
    // Soft studio reflections: real fabric materials (specular sheen, normal-
    // mapped weave) look flat and near-black without an environment.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.9;
    pmrem.dispose();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8f8a82, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(0.3, 1, 1);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xfff2e0, 0.5);
    fill.position.set(-1, 0.2, 0.6);
    this.scene.add(fill);
    this.scene.add(this.group);
  }

  static async load(url: string, kind: GarmentKind, W: number, H: number): Promise<Garment3D> {
    const g = new Garment3D(W, H);
    g.kind = kind;
    const gltf = await new GLTFLoader().loadAsync(url);
    // Real garment files come in several parts (body, collar, cuffs,
    // buttons…), each with its own material, and sometimes include the
    // mannequin. Merge every garment part into one mesh — one material group
    // per part — so the whole garment shares one rig.
    gltf.scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    // The mannequin skeleton, if the file carries one (kept by the uploader as
    // "joint:*" markers, or the original joint nodes of an unprepared export).
    const joints = new Map<JointName, THREE.Vector3>();
    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
      else if (o.name) {
        const j = canonicalJoint(o.name);
        if (j && !joints.has(j)) joints.set(j, new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
      }
    });
    if (!meshes.length) throw new Error("The model contains no mesh.");
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    for (const mesh of meshes) {
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material;
      if (meshes.length > 1 && (MANNEQUIN.test(mesh.name) || MANNEQUIN.test(mat?.name ?? ""))) continue;
      const geo = mesh.geometry.clone();
      geo.applyMatrix4(mesh.matrixWorld);
      // Same attribute set on every part, or they cannot be merged.
      for (const k of Object.keys(geo.attributes)) if (!["position", "normal", "uv"].includes(k)) geo.deleteAttribute(k);
      geo.morphAttributes = {};
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) geo.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
      geos.push(geo);
      mats.push(mat);
    }
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, true);
    if (!geo) throw new Error("Could not combine the model's parts.");
    if (!geo.groups.length) geo.addGroup(0, geo.index!.count, 0);
    if (kind === "top") {
      if (TOP_SKELETON.every((j) => joints.has(j)))
        g.rigTopSkeleton(geo, joints, geos.map((x) => x.attributes.position.count));
      else g.rigTop(geo);
    } else g.rigBottom(geo);
    g.finish(geo, mats);
    return g;
  }

  // ---------------------------------------------------------------- rigging

  private prep(geo: THREE.BufferGeometry) {
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    geo.translate(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2);
    this.dims.yMin = bb.min.y;
    this.dims.yMax = bb.max.y;
    return { pos: geo.attributes.position, n: geo.attributes.position.count, h: bb.max.y - bb.min.y };
  }

  /** Max |x| of the vertices in a horizontal band `fromTop` down the garment. */
  private halfAt(pos: Attr, n: number, h: number, fromTop: number) {
    const y = this.dims.yMax - h * fromTop;
    let m = 0;
    for (let i = 0; i < n; i++) if (Math.abs(pos.getY(i) - y) < h * 0.02) m = Math.max(m, Math.abs(pos.getX(i)));
    return m;
  }

  private rigTop(geo: THREE.BufferGeometry) {
    const { pos, n, h } = this.prep(geo);
    const lower = [0.75, 0.8, 0.85, 0.9].map((f) => this.halfAt(pos, n, h, f)).sort((a, b) => a - b);
    const half = (lower[1] + lower[2]) / 2 || h * 0.35;
    let jointFrac = 0.15;
    for (let f = 0.04; f < 0.5; f += 0.02) {
      if (this.halfAt(pos, n, h, f) > half * 1.12) {
        jointFrac = f;
        break;
      }
    }
    const yJoint = this.dims.yMax - h * jointFrac;
    const yWaist = this.dims.yMin + (yJoint - this.dims.yMin) * 0.45;
    Object.assign(this.dims, { half, yJoint });
    // Shoulder-joint span ≈ chest half-width / 0.53; head centre ≈ 0.63 span
    // above the shoulder joints.
    this.addOccluders(new THREE.Vector3(0, yJoint + half * 1.2, 0), half / 0.53);

    // The back neckline sits above the front one; on a real person the neck
    // hides it, but an overlay would draw it over the neck — so drop back-panel
    // triangles above the front neckline and let the neck show.
    let frontNeck = -Infinity;
    for (let i = 0; i < n; i++) if (pos.getZ(i) > 0 && Math.abs(pos.getX(i)) < half * 0.3) frontNeck = Math.max(frontNeck, pos.getY(i));
    // A hood (or high collar) rises well above the front neckline and must stay.
    const hasHood = Number.isFinite(frontNeck) && this.dims.yMax - frontNeck > h * 0.2;
    if (geo.index && Number.isFinite(frontNeck) && !hasHood) {
      // Filter per material group so each part keeps the right material.
      const src = geo.index.array, keep: number[] = [];
      const groups = geo.groups.length ? geo.groups : [{ start: 0, count: src.length, materialIndex: 0 }];
      const rebuilt: { start: number; count: number; materialIndex?: number }[] = [];
      for (const grp of groups) {
        const start = keep.length;
        for (let t = grp.start; t < grp.start + grp.count; t += 3) {
          const tri = [src[t], src[t + 1], src[t + 2]];
          const hidden = tri.every((k) => pos.getZ(k) < 0 && pos.getY(k) > frontNeck && Math.abs(pos.getX(k)) < half);
          if (!hidden) keep.push(...tri);
        }
        rebuilt.push({ start, count: keep.length - start, materialIndex: grp.materialIndex });
      }
      geo.setIndex(keep);
      geo.clearGroups();
      for (const grp of rebuilt) geo.addGroup(grp.start, grp.count, grp.materialIndex);
    }

    // Bones: 0 torso, 1 left arm (-X), 2 right arm (+X), 3 hem.
    //
    // Sleeve membership is decided by the sleeve's own geometry, not by "how
    // far out" a vertex is: the underside of a sleeve sits close to the body,
    // and a distance rule half-binds it, so it stays behind and stretches into
    // slivers when the arm lifts. Instead, measure each sleeve's axis (shoulder
    // joint → sleeve centroid) and radius, and bind everything inside that tube.
    const joints = { L: new THREE.Vector3(-half, yJoint, 0), R: new THREE.Vector3(half, yJoint, 0) };
    const sum = { L: new THREE.Vector3(), R: new THREE.Vector3() }, cnt = { L: 0, R: 0 };
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      if (y > yJoint - h * 0.45 && Math.abs(x) > half * 1.25) {
        const side = x < 0 ? "L" : "R";
        sum[side].add(new THREE.Vector3(x, y, pos.getZ(i)));
        cnt[side]++;
      }
    }
    for (const side of ["L", "R"] as const) {
      const key = side === "L" ? "armL" : "armR";
      this.rest[key] = cnt[side]
        ? sum[side].clone().divideScalar(cnt[side]).sub(joints[side]).normalize()
        : new THREE.Vector3(side === "L" ? -1 : 1, -1, 0).normalize();
    }
    // Sleeve radius: mean distance of clear sleeve vertices from their axis.
    const radius = { L: 0, R: 0 }, rc = { L: 0, R: 0 };
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      if (y > yJoint - h * 0.45 && Math.abs(x) > half * 1.25) {
        const side = x < 0 ? "L" : "R";
        const dir = this.rest[side === "L" ? "armL" : "armR"];
        p.set(x, y, pos.getZ(i)).sub(joints[side]);
        radius[side] += p.clone().sub(dir.clone().multiplyScalar(p.dot(dir))).length();
        rc[side]++;
      }
    }
    const R = { L: rc.L ? radius.L / rc.L : h * 0.1, R: rc.R ? radius.R / rc.R : h * 0.1 };

    const idx = new Uint16Array(n * 4), wts = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const side = x < 0 ? "L" : "R";
      const dir = this.rest[side === "L" ? "armL" : "armR"];
      p.set(x, y, pos.getZ(i)).sub(joints[side]);
      const along = p.dot(dir);
      const perp = p.clone().sub(dir.clone().multiplyScalar(along)).length();
      const arm =
        y > yJoint - h * 0.5
          ? smooth(-h * 0.02, h * 0.05, along) * (1 - smooth(R[side] * 1.25, R[side] * 1.8, perp))
          : 0;
      // Hem: weight grows from the waist down to ~0.75 at the bottom edge.
      const hem = (1 - arm) * 0.75 * smooth(yWaist, this.dims.yMin, y);
      idx.set([0, x < 0 ? 1 : 2, 3, 0], i * 4);
      wts.set([1 - arm - hem, arm, hem, 0], i * 4);
    }
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(idx, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(wts, 4));

    const root = new THREE.Bone();
    const armL = new THREE.Bone(), armR = new THREE.Bone(), hem = new THREE.Bone();
    armL.position.set(-half, yJoint, 0);
    armR.position.set(half, yJoint, 0);
    hem.position.set(0, yWaist, 0);
    root.add(armL, armR, hem);
    this.bones = { root, armL, armR, hem };
    // Sleeves: soft and bouncy. Hem: slower, heavier swing.
    this.springs = { armL: new QuatSpring(90, 11), armR: new QuatSpring(90, 11), hem: new QuatSpring(40, 7, 0.45) };
  }

  /**
   * Rig a top from the skeleton of the mannequin it was simulated on.
   *
   * Works for any pose the garment was exported in (walking, arms bent…):
   * the garment is first turned so the mannequin faces +Z with its shoulder
   * line on X and spine on Y. Sleeves get an upper-arm and a forearm bone, so
   * they bend at the elbow and follow the wearer's arms fully.
   *
   * Which cloth belongs to an arm is decided per pattern piece when the file
   * has them (a sleeve is its own piece, the armhole seam is the boundary),
   * else per vertex; the result is then blurred over a few cm so seams stay
   * closed when the arm moves.
   */
  private rigTopSkeleton(geo: THREE.BufferGeometry, J: Map<JointName, THREE.Vector3>, pieces: number[]) {
    const get = (j: JointName) => J.get(j)!.clone();
    // Anatomical right → left is +X for a mannequin facing +Z, whatever way
    // the file faces. Its right arm then sits screen-left: the "L" bones.
    const A = { s: get("rightShoulder"), e: get("rightElbow"), w: get("rightWrist") };
    const B = { s: get("leftShoulder"), e: get("leftElbow"), w: get("leftWrist") };
    const pelvis = get("pelvis"), neck = get("neck");
    const headJ = J.has("head") ? get("head") : null;
    const across = B.s.clone().sub(A.s).normalize();
    const upRaw = neck.clone().sub(pelvis);
    const up = upRaw.sub(across.clone().multiplyScalar(upRaw.dot(across))).normalize();
    const fwd = new THREE.Vector3().crossVectors(across, up).normalize();
    const toCanon = new THREE.Matrix4().makeBasis(across, up, fwd).invert();
    geo.applyMatrix4(toCanon);
    const pts = [A.s, A.e, A.w, B.s, B.e, B.w, pelvis, neck, ...(headJ ? [headJ] : [])];
    pts.forEach((q) => q.applyMatrix4(toCanon));
    // Shoulder midpoint on the X/Z origin, so it is the anchor.
    const mid = A.s.clone().add(B.s).multiplyScalar(0.5);
    geo.translate(-mid.x, 0, -mid.z);
    pts.forEach((q) => q.set(q.x - mid.x, q.y, q.z - mid.z));
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const yJoint = (A.s.y + B.s.y) / 2;
    const span = A.s.distanceTo(B.s);
    this.skel = true;
    this.span = span;
    this.torsoLen = Math.max(1e-6, yJoint - pelvis.y);
    Object.assign(this.dims, { yMin: bb.min.y, yMax: bb.max.y, yJoint, half: span / 2 });
    const yWaist = bb.min.y + (yJoint - bb.min.y) * 0.45;
    // The "Head" joint is at the base of the skull; the head's centre is a
    // little above it.
    const headC = (headJ ?? neck.clone().add(new THREE.Vector3(0, span * 0.3, 0))).clone().add(new THREE.Vector3(0, span * 0.1, span * 0.02));
    this.addOccluders(headC, span, neck);

    // Distance from p to the SURFACE of the torso (an elliptic cylinder along
    // the spine, extended up for the hood) and of each arm (a capsule).
    const closest = (p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) => {
      const ab = b.clone().sub(a);
      const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / Math.max(1e-9, ab.lengthSq())));
      return a.clone().addScaledVector(ab, t);
    };
    const headTop = neck.clone().add(new THREE.Vector3(0, span * 0.7, 0));
    const tx = span * 0.42, tz = span * 0.3, armR = span * 0.12;
    const torsoDist = (p: THREE.Vector3) => {
      const c = closest(p, pelvis, headTop);
      const r = Math.hypot((p.x - c.x) / tx, (p.z - c.z) / tz);
      return r > 1 ? p.distanceTo(c) * (1 - 1 / r) : 0;
    };
    const armDist = (p: THREE.Vector3, arm: typeof A) =>
      Math.max(0, Math.min(p.distanceTo(closest(p, arm.s, arm.e)), p.distanceTo(closest(p, arm.e, arm.w))) - armR);

    // 1) label every vertex: 0 torso, 1 arm A, 2 arm B.
    const pos = geo.attributes.position, n = pos.count;
    const label = new Uint8Array(n);
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i);
      const dT = torsoDist(p), dA = armDist(p, A), dB = armDist(p, B);
      // Ties (armpit) go to the torso; an arm must be clearly closer.
      label[i] = Math.min(dA, dB) + span * 0.02 < dT ? (dA <= dB ? 1 : 2) : 0;
    }
    // 2) whole pattern pieces: a sleeve is a sleeve end to end.
    if (pieces.length > 1) {
      let start = 0;
      for (const count of pieces) {
        const votes = [0, 0, 0];
        for (let i = start; i < start + count; i++) votes[label[i]]++;
        const win = votes[1] + votes[2] > votes[0] ? (votes[1] >= votes[2] ? 1 : 2) : 0;
        label.fill(win, start, start + count);
        start += count;
      }
    }
    // 3) blur the arm membership over ~3 cm (spatial hash) so the seam
    //    vertices of neighbouring pieces get the same weights.
    const R = span * 0.09, cell = R;
    const key = (x: number, y: number, z: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    const grid = new Map<string, number[]>();
    for (let i = 0; i < n; i++) {
      const k = key(pos.getX(i), pos.getY(i), pos.getZ(i));
      (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
    }
    const armA = new Float32Array(n), armB = new Float32Array(n);
    const q = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i);
      const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell), cz = Math.floor(p.z / cell);
      let wSum = 0, a1 = 0, b1 = 0;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
            if (!list) continue;
            for (const j of list) {
              const d = p.distanceTo(q.fromBufferAttribute(pos, j));
              if (d > R) continue;
              const w = 1 - d / R;
              wSum += w;
              if (label[j] === 1) a1 += w;
              else if (label[j] === 2) b1 += w;
            }
          }
      armA[i] = a1 / wSum;
      armB[i] = b1 / wSum;
    }

    // 4) weights: torso (+ hem below the waist), upper arm / forearm split at
    //    the elbow's bisector plane.
    const elbowSplit = (arm: typeof A) => {
      const nrm = arm.e.clone().sub(arm.s).normalize().add(arm.w.clone().sub(arm.e).normalize()).normalize();
      return (v3: THREE.Vector3) => smooth(-span * 0.08, span * 0.08, v3.clone().sub(arm.e).dot(nrm));
    };
    const foreA = elbowSplit(A), foreB = elbowSplit(B);
    const idx = new Uint16Array(n * 4), wts = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i);
      const sideA = armA[i] >= armB[i];
      const wArm = sideA ? armA[i] : armB[i];
      const f = sideA ? foreA(p) : foreB(p);
      const wTorso = 1 - wArm;
      const hem = wTorso * 0.75 * smooth(yWaist, bb.min.y, p.y);
      idx.set([0, sideA ? 1 : 3, sideA ? 2 : 4, 5], i * 4);
      wts.set([wTorso - hem, wArm * (1 - f), wArm * f, hem], i * 4);
    }
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(idx, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(wts, 4));

    const root = new THREE.Bone();
    const upperL = new THREE.Bone(), foreL = new THREE.Bone(), upperR = new THREE.Bone(), foreR = new THREE.Bone(), hem = new THREE.Bone();
    upperL.position.copy(A.s);
    foreL.position.copy(A.e.clone().sub(A.s));
    upperR.position.copy(B.s);
    foreR.position.copy(B.e.clone().sub(B.s));
    hem.position.set(0, yWaist, 0);
    upperL.add(foreL);
    upperR.add(foreR);
    root.add(upperL, upperR, hem);
    this.bones = { root, upperL, foreL, upperR, foreR, hem };
    this.segLen = {
      upperL: A.e.distanceTo(A.s),
      foreL: A.w.distanceTo(A.e),
      upperR: B.e.distanceTo(B.s),
      foreR: B.w.distanceTo(B.e),
    };
    this.rest = {
      upperL: A.e.clone().sub(A.s).normalize(),
      foreL: A.w.clone().sub(A.e).normalize(),
      upperR: B.e.clone().sub(B.s).normalize(),
      foreR: B.w.clone().sub(B.e).normalize(),
    };
    // Sleeves contain the arms, so they track them closely (stiffer springs).
    this.springs = {
      upperL: new QuatSpring(150, 18), foreL: new QuatSpring(150, 18),
      upperR: new QuatSpring(150, 18), foreR: new QuatSpring(150, 18),
      hem: new QuatSpring(40, 7, 0.45),
    };
  }

  /** Head (and neck) stand-ins, sized relative to the shoulder-joint span. */
  private addOccluders(head: THREE.Vector3, span: number, neck?: THREE.Vector3) {
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false });
    const make = (at: THREE.Vector3, rx: number, ry: number, rz: number) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat);
      m.position.copy(at);
      m.scale.set(rx, ry, rz);
      m.renderOrder = -1; // before the garment, or it cannot hide anything
      this.group.add(m);
      return m;
    };
    this.headRest.copy(head);
    this.headUnit = span;
    // Cranium (ear to ear) plus jaw and chin, which sit lower and forward:
    // without the jaw, the sides of a hood show over the cheeks.
    const cranium = make(new THREE.Vector3(), span * 0.32, span * 0.33, span * 0.28);
    const jaw = make(new THREE.Vector3(0, -span * 0.17, span * 0.12), span * 0.2, span * 0.17, span * 0.17);
    this.head = new THREE.Group();
    this.head.add(cranium, jaw);
    this.head.position.copy(head);
    this.group.add(this.head);
    if (neck) make(neck, span * 0.15, span * 0.3, span * 0.15);
  }

  /**
   * Camera-space vector a→b (metres) that lines up with the image: x/y from
   * the screen, depth from the 3D pose. The pose's own depth is often far off
   * — a raised forearm can come back pointing at the camera, and the sleeve
   * would then end halfway up the arm. For a limb, the 3D bone length fixes
   * how far it leans toward or away from the camera.
   */
  /**
   * Direction of a sleeve segment that lines up with the picture: in-plane
   * direction from the screen, and leaning toward/away from the camera only as
   * far as the garment's own segment (`lenPx` long when flat) needs to end
   * where the limb ends in the image — so a cuff lands on the wrist. The 3D
   * pose only decides toward or away: its depth and bone lengths are least
   * reliable close to the camera, where a raised forearm comes back pointing
   * at the lens.
   */
  private aim(aW: V3, bW: V3, aPx: V2 | undefined, bPx: V2 | undefined, lenPx: number) {
    const w = v(bW).sub(v(aW));
    if (!aPx || !bPx) return w;
    const x = bPx.x - aPx.x, y = -(bPx.y - aPx.y);
    const z = Math.sqrt(Math.max(0, lenPx * lenPx - x * x - y * y));
    // Arms reach forward far more often than back: away only when sure.
    return new THREE.Vector3(x, y, w.z < -0.3 * w.length() ? -z : z);
  }

  private lift(aW: V3, bW: V3, aPx: V2 | undefined, bPx: V2 | undefined, ppm: number, limb = true) {
    const w = v(bW).sub(v(aW));
    if (!aPx || !bPx) return w;
    const x = (bPx.x - aPx.x) / ppm, y = -(bPx.y - aPx.y) / ppm;
    if (!limb) return new THREE.Vector3(x, y, w.z);
    const z = Math.sqrt(Math.max(0, w.lengthSq() - x * x - y * y));
    return new THREE.Vector3(x, y, Math.sign(w.z) * z);
  }

  /** Moves the head stand-in onto the wearer's tracked head (smoothed); keeps
   *  the mannequin's head position while the ears are not visible. */
  private placeHead(p: TopPose, q: THREE.Quaternion, sMidW: THREE.Vector3, sx: number, sy: number, ppm: number) {
    if (!this.head) return;
    const u = this.headUnit;
    let target = this.headRest;
    if (p.head) {
      // Garment space: the shoulder midpoint is (0, yJoint, 0).
      const sMidPx = { x: (p.sL.x + p.sR.x) / 2, y: (p.sL.y + p.sR.y) / 2 };
      const d = this.lift(sMidW, p.head, sMidPx, p.screen?.head, ppm, false).applyQuaternion(q.clone().invert());
      // Ears sit a little below and behind the head's centre.
      const local = new THREE.Vector3((d.x * ppm) / sx, (d.y * ppm) / sy + this.dims.yJoint + u * 0.04, (d.z * ppm) / sx + u * 0.03);
      if (local.distanceTo(this.headRest) < u * 0.6) target = local;
    }
    this.headAt = this.headAt ? this.headAt.lerp(target, 0.35) : target.clone();
    this.head.position.copy(this.headAt);
  }

  private rigBottom(geo: THREE.BufferGeometry) {
    const { pos, n, h } = this.prep(geo);
    const { yMin, yMax } = this.dims;
    // Trousers split into two legs below the crotch: find the highest band
    // with an empty gap down the middle. No gap anywhere → it is a skirt.
    const gap = h * 0.015;
    let crotch = -Infinity;
    for (let f = 0.1; f < 0.85; f += 0.02) {
      const y = yMax - h * f;
      let any = false, centre = false;
      for (let i = 0; i < n; i++) {
        if (Math.abs(pos.getY(i) - y) < h * 0.01) {
          any = true;
          if (Math.abs(pos.getX(i)) < gap) {
            centre = true;
            break;
          }
        }
      }
      if (any && !centre) {
        crotch = y;
        break;
      }
    }
    const hasLegs = Number.isFinite(crotch);
    const half = this.halfAt(pos, n, h, 0.05) || h * 0.2;

    const idx = new Uint16Array(n * 4), wts = new Float32Array(n * 4);
    const root = new THREE.Bone();
    if (hasLegs) {
      // Leg centre: average |x| of a band just below the crotch.
      let sx = 0, c = 0;
      const yBand = crotch - h * 0.08;
      for (let i = 0; i < n; i++) {
        if (Math.abs(pos.getY(i) - yBand) < h * 0.015) {
          sx += Math.abs(pos.getX(i));
          c++;
        }
      }
      const legX = c ? sx / c : half * 0.5;
      const yHip = crotch + (yMax - crotch) * 0.4;
      const yKnee = crotch - (crotch - yMin) * 0.5;
      Object.assign(this.dims, { half, legX, yHip, yKnee, hasLegs });
      // Bones: 0 pelvis, 1 thigh L, 2 shin L, 3 thigh R, 4 shin R.
      for (let i = 0; i < n; i++) {
        const x = pos.getX(i), y = pos.getY(i);
        const leg = smooth(crotch + h * 0.12, crotch - h * 0.02, y);
        const knee = smooth(yKnee + h * 0.05, yKnee - h * 0.05, y);
        const [thigh, shin] = x < 0 ? [1, 2] : [3, 4];
        idx.set([0, thigh, shin, 0], i * 4);
        wts.set([1 - leg, leg * (1 - knee), leg * knee, 0], i * 4);
      }
      const thighL = new THREE.Bone(), shinL = new THREE.Bone(), thighR = new THREE.Bone(), shinR = new THREE.Bone();
      thighL.position.set(-legX, yHip, 0);
      thighR.position.set(legX, yHip, 0);
      shinL.position.set(0, yKnee - yHip, 0);
      shinR.position.set(0, yKnee - yHip, 0);
      thighL.add(shinL);
      thighR.add(shinR);
      root.add(thighL, thighR);
      this.bones = { root, thighL, shinL, thighR, shinR };
      // Legs are bone, not cloth: stiff springs that track closely.
      this.springs = {
        thighL: new QuatSpring(260, 30),
        shinL: new QuatSpring(260, 30),
        thighR: new QuatSpring(260, 30),
        shinR: new QuatSpring(260, 30),
      };
    } else {
      // Skirt: pelvis + a swinging hem.
      const yHip = yMax - h * 0.12;
      Object.assign(this.dims, { half, yHip, hasLegs });
      for (let i = 0; i < n; i++) {
        const hem = 0.85 * smooth(yHip, yMin, pos.getY(i));
        idx.set([0, 1, 0, 0], i * 4);
        wts.set([1 - hem, hem, 0, 0], i * 4);
      }
      const hem = new THREE.Bone();
      hem.position.set(0, yHip, 0);
      root.add(hem);
      this.bones = { root, hem };
      this.springs = { hem: new QuatSpring(35, 6, 0.4) };
    }
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(idx, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(wts, 4));
  }

  private finish(geo: THREE.BufferGeometry, materials: THREE.Material[]) {
    const mats = materials.map((m) => {
      const mat = m.clone() as THREE.MeshStandardMaterial;
      // Outside of the fabric only: looking into a collar or waistband should
      // show the wearer, not the inside of the garment as a flat plate.
      mat.side = THREE.FrontSide;
      return mat;
    });
    const skinned = new THREE.SkinnedMesh(geo, mats.length === 1 ? mats[0] : mats);
    skinned.add(this.bones.root);
    skinned.updateMatrixWorld(true);
    const order =
      this.kind === "top"
        ? this.skel
          ? ["root", "upperL", "foreL", "upperR", "foreR", "hem"]
          : ["root", "armL", "armR", "hem"]
        : this.dims.hasLegs
          ? ["root", "thighL", "shinL", "thighR", "shinR"]
          : ["root", "hem"];
    skinned.bind(new THREE.Skeleton(order.map((k) => this.bones[k])));
    skinned.frustumCulled = false;
    this.group.add(skinned);
  }

  // ---------------------------------------------------------------- posing

  /** Body frame from a left→right joint pair and an "up" hint. */
  private frame(left: THREE.Vector3, right: THREE.Vector3, upHint: THREE.Vector3) {
    const across = right.clone().sub(left).normalize();
    const up = upHint.clone().sub(across.clone().multiplyScalar(upHint.dot(across))).normalize();
    // A phone held low makes the body appear to lean back; cap that tilt so
    // the garment is not rendered as if seen from above.
    if (Math.abs(up.z) > 0.12) {
      up.z = Math.sign(up.z) * 0.12;
      up.sub(across.clone().multiplyScalar(up.dot(across))).normalize();
    }
    const fwd = new THREE.Vector3().crossVectors(across, up).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, fwd));
  }

  /** Places the group, then returns the time step and the body's acceleration
   *  (m/s², in the garment's own frame) for the springs. */
  private place(q: THREE.Quaternion, sx: number, sy: number, anchorY: number, screen: V2, ppm: number, t: number) {
    this.group.quaternion.copy(q);
    this.group.scale.set(sx, sy, sx);
    const target = new THREE.Vector3(screen.x, -screen.y, 0);
    const anchor = new THREE.Vector3(0, anchorY, 0).multiply(this.group.scale).applyQuaternion(q);
    this.group.position.copy(target.clone().sub(anchor));

    const dt = this.lastT < 0 ? 1 / 30 : Math.min(0.05, Math.max(0.005, (t - this.lastT) / 1000));
    this.lastT = t;
    const posM = target.divideScalar(ppm);
    let acc = new THREE.Vector3();
    if (this.lastPos) {
      const vel = posM.clone().sub(this.lastPos).divideScalar(dt);
      acc = vel.clone().sub(this.lastVel).divideScalar(dt);
      this.lastVel = vel;
    }
    this.lastPos = posM;
    // Ignore jitter-scale accelerations, cap violent ones.
    if (acc.length() < 0.6) acc.set(0, 0, 0);
    acc.clampLength(0, 12).applyQuaternion(q.clone().invert());
    return { dt, acc };
  }

  /** Swing impulse for a hanging part: it lags behind the body's acceleration. */
  private lagImpulse(acc: THREE.Vector3, gain: number) {
    return new THREE.Vector3(acc.z * gain * 0.5, 0, -acc.x * gain);
  }

  updateTop(p: TopPose, cal: Calib, t: number) {
    const wL = v(p.wsL), wR = v(p.wsR);
    const sMidW = wL.clone().add(wR).multiplyScalar(0.5);
    const q = this.frame(wL, wR, p.whMid ? sMidW.clone().sub(v(p.whMid)) : new THREE.Vector3(0, 1, 0));
    const shoulder3D = wR.clone().sub(wL);
    const shoulderPx = Math.hypot(p.sR.x - p.sL.x, p.sR.y - p.sL.y);
    const L = shoulder3D.length();
    const ppm = shoulderPx / Math.max(Math.hypot(shoulder3D.x, shoulder3D.y), L * 0.35);
    const { half, yJoint, yMin } = this.dims;
    if (this.skel) return this.updateTopSkeleton(p, cal, t, { wL, wR, sMidW, q, L, ppm, shoulderPx });
    // Garment chest = the wearer's chest plus ~12% ease. With a body scan the
    // chest is measured; without one, ≈ 0.94 × the shoulder-joint width.
    const sx = ((ppm * L * (cal.chestRatio ?? 0.94) * 1.12) / (2 * half)) * cal.scale;
    const torso = p.whMid ? sMidW.distanceTo(v(p.whMid)) : L * 1.3;
    const sy = Math.min(sx * 1.12, Math.max(sx * 0.88, ((ppm * torso * 1.15) / Math.max(1e-6, yJoint - yMin)) * cal.scale));
    const mid = { x: (p.sL.x + p.sR.x) / 2 + cal.offsetX * shoulderPx, y: (p.sL.y + p.sR.y) / 2 + cal.offsetY * shoulderPx };
    const { dt, acc } = this.place(q, sx, sy, yJoint, mid, ppm, t);
    this.placeHead(p, q, sMidW, sx, sy, ppm);

    // Sleeves aim 70% of the way along the upper arm (fabric hangs between its
    // own shape and the arm); with the elbow out of view, assume a hanging arm.
    const inv = q.clone().invert();
    const sleeve = (key: "armL" | "armR", shoulder: THREE.Vector3, sPx: V2, elbow?: V3, ePx?: V2) => {
      const rest = this.rest[key];
      let dir = new THREE.Vector3(rest.x > 0 ? 0.25 : -0.25, -1, 0).normalize();
      if (elbow) {
        dir = this.lift(shoulder, elbow, sPx, ePx, ppm).applyQuaternion(inv);
        dir.set(dir.x / sx, dir.y / sy, dir.z / sx).normalize();
      }
      const target = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(rest, dir), 0.7);
      this.bones[key].quaternion.copy(this.springs[key].step(target, dt, this.lagImpulse(acc, 4)));
    };
    sleeve("armL", wL, p.sL, p.weL, p.screen?.eL);
    sleeve("armR", wR, p.sR, p.weR, p.screen?.eR);
    this.bones.hem.quaternion.copy(this.springs.hem.step(new THREE.Quaternion(), dt, this.lagImpulse(acc, 3)));
  }

  private updateTopSkeleton(
    p: TopPose,
    cal: Calib,
    t: number,
    c: { wL: THREE.Vector3; wR: THREE.Vector3; sMidW: THREE.Vector3; q: THREE.Quaternion; L: number; ppm: number; shoulderPx: number },
  ) {
    const { wL, wR, sMidW, q, L, ppm, shoulderPx } = c;
    // The mannequin's shoulder joints map onto the wearer's: exact width. A
    // body scan widens/narrows for this wearer's chest (0.94 is typical).
    const fit = cal.chestRatio ? Math.min(1.25, Math.max(0.85, cal.chestRatio / 0.94)) : 1;
    const sx = ((ppm * L) / this.span) * cal.scale * fit;
    const torso = p.whMid ? sMidW.distanceTo(v(p.whMid)) : undefined;
    const sy = torso ? Math.min(sx * 1.15, Math.max(sx * 0.85, ((ppm * torso) / this.torsoLen) * cal.scale)) : sx;
    const mid = { x: (p.sL.x + p.sR.x) / 2 + cal.offsetX * shoulderPx, y: (p.sL.y + p.sR.y) / 2 + cal.offsetY * shoulderPx };
    const { dt, acc } = this.place(q, sx, sy, this.dims.yJoint, mid, ppm, t);
    this.placeHead(p, q, sMidW, sx, sy, ppm);

    const inv = q.clone().invert();
    const toLocal = (d: THREE.Vector3) => {
      d.applyQuaternion(inv);
      return d.set(d.x / sx, d.y / sy, d.z / sx).normalize();
    };
    const armBones = (side: "L" | "R", shoulder: THREE.Vector3, sPx: V2, elbow?: V3, ePx?: V2, wrist?: V3, wPx?: V2) => {
      const hang = new THREE.Vector3(side === "L" ? -0.12 : 0.12, -1, 0).normalize();
      const px = (sx + sy) / 2; // garment units → screen px
      const upLen = this.segLen[`upper${side}`] * px;
      const uCam = elbow ? this.aim(shoulder, elbow, sPx, ePx, upLen) : null;
      const dU = uCam ? toLocal(uCam.clone()) : hang;
      // The forearm aims from where the SLEEVE's elbow is on screen, so the
      // cuff lands on the wrist even if the sleeve's upper arm is a little
      // shorter or longer than the wearer's.
      const k = uCam && ePx ? upLen / uCam.length() : 0;
      const gElbowPx = uCam && ePx ? { x: sPx.x + uCam.x * k, y: sPx.y - uCam.y * k } : ePx;
      const dF = elbow && wrist ? toLocal(this.aim(elbow, wrist, gElbowPx, wPx, this.segLen[`fore${side}`] * px)) : dU.clone();
      const qU = new THREE.Quaternion().setFromUnitVectors(this.rest[`upper${side}`], dU);
      const qF = new THREE.Quaternion().setFromUnitVectors(this.rest[`fore${side}`], dF.applyQuaternion(qU.clone().invert()));
      this.bones[`upper${side}`].quaternion.copy(this.springs[`upper${side}`].step(qU, dt, this.lagImpulse(acc, 2)));
      this.bones[`fore${side}`].quaternion.copy(this.springs[`fore${side}`].step(qF, dt, this.lagImpulse(acc, 2)));
    };
    armBones("L", wL, p.sL, p.weL, p.screen?.eL, p.wwL, p.screen?.wL);
    armBones("R", wR, p.sR, p.weR, p.screen?.eR, p.wwR, p.screen?.wR);
    this.bones.hem.quaternion.copy(this.springs.hem.step(new THREE.Quaternion(), dt, this.lagImpulse(acc, 3)));
  }

  updateBottom(p: BottomPose, cal: Calib, t: number) {
    const hL = v(p.whL), hR = v(p.whR);
    const hMidW = hL.clone().add(hR).multiplyScalar(0.5);
    const q = this.frame(hL, hR, p.wsMid ? v(p.wsMid).sub(hMidW) : new THREE.Vector3(0, 1, 0));
    const hip3D = hR.clone().sub(hL);
    const hipPx = Math.hypot(p.hR.x - p.hL.x, p.hR.y - p.hL.y);
    const L = hip3D.length();
    const ppm = hipPx / Math.max(Math.hypot(hip3D.x, hip3D.y), L * 0.35);
    const { half, legX, yHip, yMin, hasLegs } = this.dims;
    // Hip joints sit roughly at the leg centres; a skirt's waist is about twice
    // the hip-joint distance across.
    // With a body scan, fit the garment's waist/hips to the measured hip width
    // (plus a little ease); otherwise put the leg centres on the hip joints.
    const sx = cal.hipRatio
      ? ((ppm * L * cal.hipRatio * 1.04) / (2 * half)) * cal.scale
      : ((ppm * L) / (hasLegs ? 2 * legX : half)) * cal.scale;
    const aMid = p.waL && p.waR ? v(p.waL).add(v(p.waR)).multiplyScalar(0.5) : undefined;
    const legLen = aMid ? hMidW.distanceTo(aMid) : undefined;
    const sy = legLen
      ? Math.min(sx * 1.15, Math.max(sx * 0.85, ((ppm * legLen * 1.02) / Math.max(1e-6, yHip - yMin)) * cal.scale))
      : sx;
    const mid = { x: (p.hL.x + p.hR.x) / 2 + cal.offsetX * hipPx, y: (p.hL.y + p.hR.y) / 2 + cal.offsetY * hipPx };
    const { dt, acc } = this.place(q, sx, sy, yHip, mid, ppm, t);

    if (!hasLegs) {
      this.bones.hem.quaternion.copy(this.springs.hem.step(new THREE.Quaternion(), dt, this.lagImpulse(acc, 3)));
      return;
    }
    const inv = q.clone().invert();
    const toLocal = (d: THREE.Vector3) => {
      d.applyQuaternion(inv);
      return d.set(d.x / sx, d.y / sy, d.z / sx).normalize();
    };
    const leg = (side: "L" | "R", hip: THREE.Vector3, knee?: V3, ankle?: V3) => {
      let qT = new THREE.Quaternion(), qS = new THREE.Quaternion();
      if (knee) {
        qT = new THREE.Quaternion().setFromUnitVectors(DOWN, toLocal(v(knee).sub(hip)));
        if (ankle) {
          const dS = toLocal(v(ankle).sub(v(knee))).applyQuaternion(qT.clone().invert());
          qS = new THREE.Quaternion().setFromUnitVectors(DOWN, dS);
        }
      }
      this.bones[`thigh${side}`].quaternion.copy(this.springs[`thigh${side}`].step(qT, dt));
      this.bones[`shin${side}`].quaternion.copy(this.springs[`shin${side}`].step(qS, dt));
    };
    leg("L", hL, p.wkL, p.waL);
    leg("R", hR, p.wkR, p.waR);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
          mat.map?.dispose();
          mat.dispose();
        }
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
