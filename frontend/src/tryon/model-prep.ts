
import { MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { canonicalJoint, type JointName } from "./joints";
import type { WearableType } from "./types";

/**
 * Prepares a real-world 3D garment / glasses model (.glb) for try-on, in the
 * browser, before it is uploaded.
 *
 * Marketplace and CLO3D / Marvelous Designer exports are messier than test
 * models: several parts, several materials, sometimes the mannequin they were
 * modelled on, 4K textures and hundreds of thousands of triangles. This:
 *   - lists the parts and drops anything that looks like a mannequin/body
 *     (the shop can override per part),
 *   - bakes every part into static geometry (no skinning / morphs),
 *   - caps textures at 2048 px,
 *   - reduces triangles to a phone-friendly budget, locking open edges so
 *     collars, cuffs and hems keep their shape,
 *   - for glasses: converts to millimetres, turns the front to +Z and puts the
 *     origin at the centre of the lenses (what the 3D glasses engine expects),
 *   - renders a front-view preview so the shop can see what "front" will be.
 */

export interface ModelPart {
  id: string;
  name: string;
  triangles: number;
  include: boolean;
  /** Why it was excluded by default, if it was. */
  note?: string;
}

export interface PrepOptions {
  /** Part ids to leave out. Undefined → use the automatic choice. */
  exclude?: string[];
  /** Turn the model 180° (if the preview shows the back). */
  flip?: boolean;
}

export interface PrepResult {
  blob: Blob;
  previewUrl: string;
  parts: ModelPart[];
  stats: {
    originalMB: number;
    preparedMB: number;
    trianglesBefore: number;
    trianglesAfter: number;
    textures: number;
    largestTexture: number;
    /** Glasses only: frame width after unit conversion. */
    widthMm?: number;
  };
  warnings: string[];
  notes: string[];
}

const MANNEQUIN = /(avatar|mannequin|wearer|human|genesis|dummy|figure|skin_?mat|body_?mesh)/i;
const MAX_TEXTURE = 2048;
const TRIANGLE_BUDGET: Record<string, number> = { glasses: 80_000, top: 60_000, bottom: 60_000 };

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** Keep only the vertices an index uses (the simplifier leaves the rest). */
function compact(geo: THREE.BufferGeometry, index: Uint32Array) {
  const remap = new Map<number, number>();
  const order: number[] = [];
  const newIndex = new Uint32Array(index.length);
  for (let i = 0; i < index.length; i++) {
    let n = remap.get(index[i]);
    if (n === undefined) {
      n = order.length;
      remap.set(index[i], n);
      order.push(index[i]);
    }
    newIndex[i] = n;
  }
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geo.attributes)) {
    const a = attr as THREE.BufferAttribute;
    const arr = new (a.array.constructor as Float32ArrayConstructor)(order.length * a.itemSize);
    for (let i = 0; i < order.length; i++) {
      for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = a.getComponent(order[i], k);
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  out.setIndex(new THREE.BufferAttribute(newIndex, 1));
  return out;
}

async function simplifyTo(geo: THREE.BufferGeometry, ratio: number) {
  if (ratio >= 0.98) return geo;
  // Weld identical vertices so edges are shared (UV seams stay split, and so
  // are locked as borders — textures do not tear).
  const welded = mergeVertices(geo);
  const index = welded.index ? Uint32Array.from(welded.index.array) : Uint32Array.from({ length: welded.attributes.position.count }, (_, i) => i);
  const positions = Float32Array.from(welded.attributes.position.array as ArrayLike<number>);
  const target = Math.max(3, Math.floor((index.length * ratio) / 3) * 3);
  await MeshoptSimplifier.ready;
  const [out] = MeshoptSimplifier.simplify(index, positions, 3, target, 0.02, ["LockBorder"]);
  const result = compact(welded, out);
  result.computeVertexNormals();
  return result;
}

function downscaleTextures(material: THREE.Material, seen: Set<THREE.Texture>, stats: { textures: number; largest: number; downscaled: number }) {
  const m = material as THREE.MeshStandardMaterial;
  const slots = ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "alphaMap"] as const;
  for (const slot of slots) {
    const tex = m[slot] as THREE.Texture | null;
    if (!tex || seen.has(tex) || !tex.image) continue;
    seen.add(tex);
    const img = tex.image as { width: number; height: number };
    stats.textures++;
    stats.largest = Math.max(stats.largest, img.width, img.height);
    const hasAlpha = slot === "alphaMap" || (slot === "map" && (m.transparent || m.alphaTest > 0));
    tex.userData.mimeType = hasAlpha ? "image/png" : "image/jpeg";
    const s = MAX_TEXTURE / Math.max(img.width, img.height);
    if (s >= 1) continue;
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * s);
    c.height = Math.round(img.height * s);
    c.getContext("2d")!.drawImage(img as CanvasImageSource, 0, 0, c.width, c.height);
    tex.image = c;
    tex.needsUpdate = true;
    stats.downscaled++;
  }
}

type Piece = { id: string; name: string; geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] };

/** Loads the file once; `prepare` can then be re-run cheaply as options change. */
export async function loadModel(file: File) {
  const buf = await file.arrayBuffer();
  const gltf = await new GLTFLoader().parseAsync(buf, "");
  gltf.scene.updateMatrixWorld(true);
  const pieces: Piece[] = [];
  // The mannequin's skeleton, if the export carries one (CLO3D / Marvelous
  // Designer / Mixamo / DAZ): the try-on rigs from these real joint positions.
  const joints = new Map<JointName, THREE.Vector3>();
  gltf.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh || !o.name) return;
    const j = canonicalJoint(o.name);
    if (j && !joints.has(j)) joints.set(j, new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  });
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
    const g = mesh.geometry.clone();
    // Static copy in world space; skinning/morph data is not used for try-on.
    for (const a of ["skinIndex", "skinWeight", "color", "tangent"]) g.deleteAttribute(a);
    g.morphAttributes = {};
    g.applyMatrix4(mesh.matrixWorld);
    pieces.push({ id: String(pieces.length), name: mesh.name || `Part ${pieces.length + 1}`, geometry: g, material: mesh.material });
  });
  if (!pieces.length) throw new Error("This file contains no 3D mesh.");
  const parts: ModelPart[] = pieces.map((p) => {
    const matNames = (Array.isArray(p.material) ? p.material : [p.material]).map((m) => m.name).join(" ");
    const isBody = MANNEQUIN.test(p.name) || MANNEQUIN.test(matNames);
    return {
      id: p.id,
      name: p.name,
      triangles: Math.round(tris(p.geometry)),
      include: !isBody,
      note: isBody ? "Looks like a mannequin/body — left out" : undefined,
    };
  });
  // Never exclude everything.
  if (parts.every((p) => !p.include)) parts.forEach((p) => (p.include = true));
  return { pieces, parts, joints, originalBytes: file.size };
}

export type LoadedModel = Awaited<ReturnType<typeof loadModel>>;

export async function prepare(model: LoadedModel, type: WearableType, opts: PrepOptions = {}): Promise<PrepResult> {
  const parts = model.parts.map((p) => ({ ...p, include: opts.exclude ? !opts.exclude.includes(p.id) : p.include }));
  const kept = model.pieces.filter((p) => parts.find((q) => q.id === p.id)?.include);
  if (!kept.length) throw new Error("Choose at least one part to keep.");
  const warnings: string[] = [];
  const notes: string[] = [];

  // Geometry: simplify proportionally to hit the triangle budget.
  const before = kept.reduce((n, p) => n + tris(p.geometry), 0);
  const budget = TRIANGLE_BUDGET[type] ?? 60_000;
  const ratio = Math.min(1, budget / before);
  const geoms: THREE.BufferGeometry[] = [];
  for (const p of kept) geoms.push(await simplifyTo(p.geometry.clone(), ratio));
  const after = geoms.reduce((n, g) => n + tris(g), 0);
  if (ratio < 0.98) notes.push(`Reduced from ${Math.round(before).toLocaleString()} to ${Math.round(after).toLocaleString()} triangles for phones (open edges kept).`);

  // Orientation / units.
  const group = new THREE.Group();
  kept.forEach((p, i) => group.add(new THREE.Mesh(geoms[i], p.material)));
  if (opts.flip) group.rotation.y = Math.PI;
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  let widthMm: number | undefined;

  if (type === "glasses") {
    // Units: frames are ~120–160 mm wide.
    const unit = size.x < 1 ? 1000 : size.x < 40 ? 10 : 1;
    // Front: the bridge, lenses and nose pads (the centre of the frame) are
    // always at the front end; the long arms run backwards. If the centre of
    // the frame sits at the −Z end, the model faces backwards: turn it round
    // (unless the user already flipped it). Outer vertices are no use here —
    // the arms span the whole depth, so their average is ~the middle.
    if (!opts.flip) {
      let zs = 0, n = 0;
      const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
      const v = new THREE.Vector3();
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i += 3) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          if (Math.abs(v.x - cx) < size.x * 0.25) {
            zs += v.z - cz;
            n++;
          }
        }
      });
      if (n > 10 && zs / n < 0) {
        group.rotation.y = Math.PI;
        group.updateMatrixWorld(true);
        notes.push("Turned the glasses to face forward (they were facing backwards).");
      }
    }
    // Origin at the centre of the lens plane: centred in X, centred on the
    // frame front in Y, just behind the front-most surface in Z.
    const b = new THREE.Box3().setFromObject(group);
    const depth = b.max.z - b.min.z;
    const front = new THREE.Box3();
    const v = new THREE.Vector3();
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        if (v.z > b.max.z - depth * 0.15) front.expandByPoint(v);
      }
    });
    const anchor = new THREE.Vector3((b.min.x + b.max.x) / 2, (front.min.y + front.max.y) / 2, front.max.z - 2 / unit);
    // world = R·(s·v) + T, and the anchor was measured after R with s = 1,
    // so T = −s·anchor puts the anchor at the origin.
    group.scale.setScalar(unit);
    group.position.set(-anchor.x * unit, -anchor.y * unit, -anchor.z * unit);
    group.updateMatrixWorld(true);
    widthMm = Math.round(size.x * unit);
    if (unit !== 1) notes.push(`Converted from ${unit === 1000 ? "metres" : "centimetres"} to millimetres.`);
    if (widthMm < 100 || widthMm > 190) warnings.push(`The frame is ${widthMm} mm wide — real frames are about 120–160 mm. Check the model's units/scale.`);
  } else {
    // Garments should stand upright (glTF is Y-up). Lying down → depth biggest.
    if (size.z > size.y * 1.2 && size.z > size.x * 1.2) {
      warnings.push("The model seems to be lying down or tilted. Re-export it with “Y up” so it stands upright.");
    }
  }

  // Textures.
  const texStats = { textures: 0, largest: 0, downscaled: 0 };
  const seen = new Set<THREE.Texture>();
  for (const p of kept) for (const m of Array.isArray(p.material) ? p.material : [p.material]) downscaleTextures(m, seen, texStats);
  if (texStats.downscaled) notes.push(`Resized ${texStats.downscaled} texture(s) larger than ${MAX_TEXTURE} px.`);
  // Metal/acetate frames are fine with plain material colours; fabric is not.
  if (texStats.textures === 0 && type !== "glasses") {
    warnings.push("No textures — it will look like plain plastic. Realistic garments need fabric textures (colour + normal map).");
  }

  // Bake transforms into geometry and export one clean static scene.
  const out = new THREE.Scene();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    const mesh = new THREE.Mesh(g, m.material);
    mesh.name = (m.name || "part").slice(0, 60);
    out.add(mesh);
  });
  // Carry the skeleton through as named markers, transformed with the model.
  if (type !== "glasses" && model.joints.size) {
    for (const [name, p] of model.joints) {
      const marker = new THREE.Object3D();
      marker.name = `joint:${name}`;
      marker.position.copy(p).applyMatrix4(group.matrixWorld);
      out.add(marker);
    }
    notes.push(`Kept the mannequin's skeleton (${model.joints.size} joints) — sleeves will bend at the elbows.`);
  }
  const glb = (await new GLTFExporter().parseAsync(out, { binary: true })) as ArrayBuffer;
  const blob = new Blob([glb], { type: "model/gltf-binary" });
  if (blob.size > 15 * 1024 * 1024) warnings.push(`Still ${(blob.size / 1048576).toFixed(1)} MB — it will load slowly on phones. Use smaller textures if you can.`);

  return {
    blob,
    previewUrl: renderPreview(out, type),
    parts,
    stats: {
      originalMB: +(model.originalBytes / 1048576).toFixed(1),
      preparedMB: +(blob.size / 1048576).toFixed(1),
      trianglesBefore: Math.round(before),
      trianglesAfter: Math.round(after),
      textures: texStats.textures,
      largestTexture: texStats.largest,
      widthMm,
    },
    warnings,
    notes,
  };
}

/** Front view (+Z), as the try-on will treat it. */
function renderPreview(scene: THREE.Scene, type: WearableType) {
  const W = 360, H = 360;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const prevEnv = scene.environment;
  scene.environment = env;
  const light = new THREE.DirectionalLight(0xffffff, 1.2);
  light.position.set(0.4, 1, 1);
  scene.add(light);
  const box = new THREE.Box3().setFromObject(scene);
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const half = Math.max(s.x, s.y) * 0.58;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, -1e5, 1e5);
  // Glasses: a slight three-quarter view reads better than dead-on.
  if (type === "glasses") cam.position.set(c.x + half * 0.9, c.y + half * 0.3, c.z + half * 2);
  else cam.position.set(c.x, c.y, c.z + half * 4);
  cam.lookAt(c);
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL("image/png");
  scene.remove(light);
  scene.environment = prevEnv;
  env.dispose();
  pmrem.dispose();
  renderer.dispose();
  return url;
}
