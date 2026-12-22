/**
 * Mesh decimation for reconstruction output, via meshoptimizer + manual GLB
 * parsing. Ported from Room Lens lib/reconstruction/simplify.ts.
 *
 * Reconstruction services return research-grade density (a chair at 1.59M
 * vertices / 56MB) — past the storage ceiling and far past what a phone should
 * download and render in AR. Welds triangle soup, simplifies to a vertex
 * budget, compacts, and repacks. Models under budget pass through untouched; a
 * model that is too large still renders, a corrupted one does not — so any
 * failure returns the input unchanged.
 *
 * Author: Muhammad Hashir Javed
 */
import { MeshoptSimplifier } from 'meshoptimizer';

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const GLB_VERSION = 2;

export const VERTEX_BUDGET = 150_000;

const COMPONENT_SIZE = { 5121: 1, 5123: 2, 5125: 4 };
const TYPE_COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

const padding = (length) => (4 - (length % 4)) % 4;

export async function simplifyGlb(bytes, budget = VERTEX_BUDGET) {
  try {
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

    if (!json || !bin || !json.accessors || !json.bufferViews) return bytes;

    const primitives = (json.meshes ?? []).flatMap((mesh) => mesh.primitives ?? []);
    if (primitives.length !== 1) return bytes;

    const primitive = primitives[0];
    if ((primitive.mode ?? 4) !== 4 || primitive.indices === undefined) return bytes;

    const positionAccessor = json.accessors[primitive.attributes.POSITION];
    if (!positionAccessor) return bytes;
    if (positionAccessor.count <= budget) return bytes;

    const indices = readIndices(json, bin, json.accessors[primitive.indices]);
    const positions = readFloats(json, bin, positionAccessor, 3);
    if (!indices || !positions) return bytes;

    // Weld before simplifying: these meshes arrive as triangle soup, so edge
    // collapse finds no shared edges and removes nothing. Key includes UVs so a
    // seam vertex stays split; normals excluded (they differ per face).
    const uvAccessor =
      primitive.attributes.TEXCOORD_0 !== undefined ? json.accessors[primitive.attributes.TEXCOORD_0] : null;
    const uvs = uvAccessor ? readFloats(json, bin, uvAccessor, 2) : null;

    const weldMap = new Map();
    const sourceOf = [];
    const weldedIndex = new Uint32Array(positionAccessor.count);

    for (let i = 0; i < positionAccessor.count; i += 1) {
      const key = uvs
        ? `${positions[i * 3].toFixed(6)},${positions[i * 3 + 1].toFixed(6)},${positions[i * 3 + 2].toFixed(6)},${uvs[i * 2].toFixed(6)},${uvs[i * 2 + 1].toFixed(6)}`
        : `${positions[i * 3].toFixed(6)},${positions[i * 3 + 1].toFixed(6)},${positions[i * 3 + 2].toFixed(6)}`;
      let mapped = weldMap.get(key);
      if (mapped === undefined) {
        mapped = weldMap.size;
        weldMap.set(key, mapped);
        sourceOf.push(i);
      }
      weldedIndex[i] = mapped;
    }

    const weldedIndices = new Uint32Array(indices.length);
    for (let i = 0; i < indices.length; i += 1) weldedIndices[i] = weldedIndex[indices[i]];

    const weldedPositions = new Float32Array(sourceOf.length * 3);
    for (let i = 0; i < sourceOf.length; i += 1) {
      const from = sourceOf[i];
      weldedPositions[i * 3] = positions[from * 3];
      weldedPositions[i * 3 + 1] = positions[from * 3 + 1];
      weldedPositions[i * 3 + 2] = positions[from * 3 + 2];
    }

    await MeshoptSimplifier.ready;

    const targetIndices = Math.max(3, budget * 2 * 3);
    const [simplified] = MeshoptSimplifier.simplify(
      weldedIndices,
      weldedPositions,
      3,
      Math.min(targetIndices, weldedIndices.length),
      0.05,
    );

    const used = new Map();
    const remapped = new Uint32Array(simplified.length);
    for (let i = 0; i < simplified.length; i += 1) {
      const original = simplified[i];
      let mapped = used.get(original);
      if (mapped === undefined) {
        mapped = used.size;
        used.set(original, mapped);
      }
      remapped[i] = mapped;
    }

    const order = new Uint32Array(used.size);
    for (const [welded, mapped] of used) order[mapped] = sourceOf[welded];

    const chunks = [];
    const bufferViews = [];
    const accessors = [];
    let cursor = 0;

    function append(data, componentType, type, count) {
      const align = padding(cursor);
      if (align > 0) {
        chunks.push(Buffer.alloc(align));
        cursor += align;
      }
      bufferViews.push({ buffer: 0, byteOffset: cursor, byteLength: data.length });
      chunks.push(data);
      cursor += data.length;
      accessors.push({ bufferView: bufferViews.length - 1, byteOffset: 0, componentType, count, type });
      return accessors.length - 1;
    }

    const newAttributes = {};
    for (const [name, accessorIndex] of Object.entries(primitive.attributes)) {
      const accessor = json.accessors[accessorIndex];
      const components = TYPE_COMPONENTS[accessor.type];
      const values = readFloats(json, bin, accessor, components);
      if (!components || !values) return bytes;

      const packed = Buffer.alloc(order.length * components * 4);
      for (let i = 0; i < order.length; i += 1) {
        for (let c = 0; c < components; c += 1) {
          packed.writeFloatLE(values[order[i] * components + c], (i * components + c) * 4);
        }
      }

      const created = append(packed, 5126, accessor.type, order.length);
      if (name === 'POSITION') {
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < order.length; i += 1) {
          for (let c = 0; c < 3; c += 1) {
            const value = values[order[i] * 3 + c];
            if (value < min[c]) min[c] = value;
            if (value > max[c]) max[c] = value;
          }
        }
        accessors[created].min = min;
        accessors[created].max = max;
      }
      newAttributes[name] = created;
    }

    const indexBytes = Buffer.alloc(remapped.length * 4);
    for (let i = 0; i < remapped.length; i += 1) indexBytes.writeUInt32LE(remapped[i], i * 4);
    const indicesAccessor = append(indexBytes, 5125, 'SCALAR', remapped.length);

    const images = json.images ?? [];
    for (const image of images) {
      if (image.bufferView === undefined) continue;
      const source = json.bufferViews[image.bufferView];
      const data = Buffer.from(bin.subarray(source.byteOffset ?? 0, (source.byteOffset ?? 0) + source.byteLength));
      const align = padding(cursor);
      if (align > 0) {
        chunks.push(Buffer.alloc(align));
        cursor += align;
      }
      bufferViews.push({ buffer: 0, byteOffset: cursor, byteLength: data.length });
      chunks.push(data);
      cursor += data.length;
      image.bufferView = bufferViews.length - 1;
    }

    primitive.attributes = newAttributes;
    primitive.indices = indicesAccessor;
    json.accessors = accessors;
    json.bufferViews = bufferViews;

    const newBin = Buffer.concat(chunks);
    json.buffers = [{ byteLength: newBin.length }];

    return repack(json, newBin);
  } catch {
    return bytes;
  }
}

function readIndices(json, bin, accessor) {
  if (!accessor || accessor.bufferView === undefined) return null;
  const view = json.bufferViews[accessor.bufferView];
  const size = COMPONENT_SIZE[accessor.componentType];
  if (!size) return null;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const buffer = Buffer.from(bin.subarray(start, start + accessor.count * size));
  const out = new Uint32Array(accessor.count);
  for (let i = 0; i < accessor.count; i += 1) {
    out[i] = size === 1 ? buffer.readUInt8(i) : size === 2 ? buffer.readUInt16LE(i * 2) : buffer.readUInt32LE(i * 4);
  }
  return out;
}

function readFloats(json, bin, accessor, components) {
  if (!accessor || accessor.bufferView === undefined) return null;
  if (accessor.componentType !== 5126) return null;
  const view = json.bufferViews[accessor.bufferView];
  if (view.byteStride && view.byteStride !== components * 4) return null;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const buffer = Buffer.from(bin.subarray(start, start + accessor.count * components * 4));
  const out = new Float32Array(accessor.count * components);
  for (let i = 0; i < out.length; i += 1) out[i] = buffer.readFloatLE(i * 4);
  return out;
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
