/**
 * Real-world scaling for reconstructed models. Ported from Room Lens
 * lib/reconstruction/scale.ts.
 *
 * Photogrammetry recovers shape, never scale. The shop owner's typed dimensions
 * are the reference the photos couldn't provide. Uniform scale on a wrapper node
 * (not per-vertex), matched on the largest extent — the difference between an AR
 * preview that answers "will this fit" and one that just looks convincing.
 *
 * Author: Muhammad Hashir Javed
 */
const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const GLB_VERSION = 2;

const padding = (length) => (4 - (length % 4)) % 4;

const UNITS = [
  { pattern: /\bmm\b|millimet/i, metres: 0.001 },
  { pattern: /\bcm\b|centimet/i, metres: 0.01 },
  { pattern: /\b(m|metres?|meters?)\b/i, metres: 1 },
  { pattern: /\b(in|inch|inches|")\b/i, metres: 0.0254 },
  { pattern: /\b(ft|feet|foot|')\b/i, metres: 0.3048 },
];

/** Reads free-text size into metres. Centimetres assumed when no unit given. */
export function parseDimensions(text) {
  if (!text) return null;
  const numbers = text.match(/\d+(?:[.,]\d+)?/g);
  if (!numbers || numbers.length < 2) return null;

  const unit = UNITS.find((c) => c.pattern.test(text))?.metres ?? 0.01;
  const values = numbers
    .slice(0, 3)
    .map((v) => Number.parseFloat(v.replace(',', '.')) * unit)
    .filter((v) => Number.isFinite(v) && v > 0);

  return values.length >= 2 ? values : null;
}

export function scaleGlbToDimensions(bytes, dimensions) {
  try {
    const target = parseDimensions(dimensions);
    if (!target) return bytes;

    if (bytes.byteLength < 12) return bytes;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) !== GLB_MAGIC) return bytes;

    let json = null;
    let bin = null;
    let offset = 12;

    while (offset + 8 <= bytes.byteLength) {
      const length = view.getUint32(offset, true);
      const type = view.getUint32(offset + 4, true);
      const start = offset + 8;
      const end = start + length;
      if (end > bytes.byteLength) break;
      if (type === CHUNK_JSON) json = JSON.parse(Buffer.from(bytes.subarray(start, end)).toString('utf8'));
      else if (type === CHUNK_BIN) bin = bytes.subarray(start, end);
      offset = end + padding(length);
    }

    if (!json || !bin) return bytes;
    const doc = json;

    // Current extent, from the POSITION accessor bounds every exporter must write.
    let largest = 0;
    for (const mesh of doc.meshes ?? []) {
      for (const primitive of mesh.primitives ?? []) {
        const accessor = doc.accessors?.[primitive.attributes.POSITION];
        if (!accessor?.min || !accessor?.max) continue;
        for (let axis = 0; axis < 3; axis += 1) largest = Math.max(largest, accessor.max[axis] - accessor.min[axis]);
      }
    }
    if (largest <= 0) return bytes;

    const factor = Math.max(...target) / largest;
    if (!Number.isFinite(factor) || factor <= 0 || Math.abs(factor - 1) < 0.001) return bytes;
    // Only a truly absurd factor (five orders of magnitude) is a mistyped dimension.
    if (factor > 100_000 || factor < 0.00001) return bytes;

    const sceneIndex = doc.scene ?? 0;
    const scene = doc.scenes?.[sceneIndex];
    if (!scene?.nodes?.length || !doc.nodes) return bytes;

    // Wrap in a new parent rather than editing an existing root that may already
    // carry its own scale or matrix.
    doc.nodes.push({ name: 'intera-scale', scale: [factor, factor, factor], children: [...scene.nodes] });
    scene.nodes = [doc.nodes.length - 1];

    return repack(doc, Buffer.from(bin));
  } catch {
    return bytes;
  }
}

function repack(json, bin) {
  const jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = padding(jsonBytes.length);
  const jsonChunk = jsonBytes.length + jsonPad;
  const binPad = padding(bin.length);
  const binChunk = bin.length + binPad;
  const total = 12 + 8 + jsonChunk + 8 + binChunk;

  const out = Buffer.alloc(total);
  let cursor = 0;
  out.writeUInt32LE(GLB_MAGIC, cursor); cursor += 4;
  out.writeUInt32LE(GLB_VERSION, cursor); cursor += 4;
  out.writeUInt32LE(total, cursor); cursor += 4;
  out.writeUInt32LE(jsonChunk, cursor); cursor += 4;
  out.writeUInt32LE(CHUNK_JSON, cursor); cursor += 4;
  jsonBytes.copy(out, cursor); cursor += jsonBytes.length;
  out.fill(0x20, cursor, cursor + jsonPad); cursor += jsonPad;
  out.writeUInt32LE(binChunk, cursor); cursor += 4;
  out.writeUInt32LE(CHUNK_BIN, cursor); cursor += 4;
  bin.copy(out, cursor); cursor += bin.length;
  out.fill(0x00, cursor, cursor + binPad);
  return new Uint8Array(out);
}
