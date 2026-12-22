/**
 * Double-siding for reconstructed models. Ported from Room Lens
 * lib/reconstruction/glb.ts.
 *
 * Photogrammetry returns open shells; glTF materials default to
 * doubleSided:false, so backfaces are culled and the model looks see-through
 * from behind. The material flag fixes Android but is dropped by model-viewer's
 * USDZ conversion for iOS Quick Look — so the robust fix is to bake a mirrored
 * copy of every triangle as real geometry. Any parse failure returns the input
 * unchanged (a transparent-backed model beats a dropped one).
 *
 * Author: Muhammad Hashir Javed
 */
const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const GLB_VERSION = 2;
const MODE_TRIANGLES = 4;
const COMPONENT_SIZE = { 5121: 1, 5123: 2, 5125: 4 };

const padding = (length) => (4 - (length % 4)) % 4;

/** Marks every material double-sided (fixes Android Scene Viewer). */
export function makeDoubleSided(bytes) {
  try {
    if (bytes.byteLength < 12) return bytes;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) !== GLB_MAGIC) return bytes;

    let json = null;
    let bin = null;
    let offset = 12;

    while (offset + 8 <= bytes.byteLength) {
      const chunkLength = view.getUint32(offset, true);
      const chunkType = view.getUint32(offset + 4, true);
      const start = offset + 8;
      const end = start + chunkLength;
      if (end > bytes.byteLength) break;
      if (chunkType === CHUNK_JSON) json = JSON.parse(Buffer.from(bytes.subarray(start, end)).toString('utf8'));
      else if (chunkType === CHUNK_BIN) bin = bytes.subarray(start, end);
      offset = end + padding(chunkLength);
    }

    if (!json?.materials?.length) return bytes;

    let changed = false;
    for (const material of json.materials) {
      if (material.doubleSided !== true) {
        material.doubleSided = true;
        changed = true;
      }
    }
    if (!changed) return bytes;

    const jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
    const jsonPad = padding(jsonBytes.length);
    const jsonChunk = jsonBytes.length + jsonPad;
    const binBytes = bin ? Buffer.from(bin) : null;
    const binPad = binBytes ? padding(binBytes.length) : 0;
    const binChunk = binBytes ? binBytes.length + binPad : 0;
    const total = 12 + 8 + jsonChunk + (binBytes ? 8 + binChunk : 0);
    const out = Buffer.alloc(total);

    let cursor = 0;
    out.writeUInt32LE(GLB_MAGIC, cursor); cursor += 4;
    out.writeUInt32LE(GLB_VERSION, cursor); cursor += 4;
    out.writeUInt32LE(total, cursor); cursor += 4;
    out.writeUInt32LE(jsonChunk, cursor); cursor += 4;
    out.writeUInt32LE(CHUNK_JSON, cursor); cursor += 4;
    jsonBytes.copy(out, cursor); cursor += jsonBytes.length;
    out.fill(0x20, cursor, cursor + jsonPad); cursor += jsonPad;

    if (binBytes) {
      out.writeUInt32LE(binChunk, cursor); cursor += 4;
      out.writeUInt32LE(CHUNK_BIN, cursor); cursor += 4;
      binBytes.copy(out, cursor); cursor += binBytes.length;
      out.fill(0x00, cursor, cursor + binPad);
    }
    return new Uint8Array(out);
  } catch {
    return bytes;
  }
}

/** Appends a reverse-wound copy of every indexed-triangle face so the mesh
 *  reads solid from both sides without relying on any renderer. */
export function bakeDoubleSided(bytes) {
  try {
    if (bytes.byteLength < 12) return bytes;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) !== GLB_MAGIC) return bytes;

    let json = null;
    let bin = null;
    let offset = 12;

    while (offset + 8 <= bytes.byteLength) {
      const chunkLength = view.getUint32(offset, true);
      const chunkType = view.getUint32(offset + 4, true);
      const start = offset + 8;
      const end = start + chunkLength;
      if (end > bytes.byteLength) break;
      if (chunkType === CHUNK_JSON) json = JSON.parse(Buffer.from(bytes.subarray(start, end)).toString('utf8'));
      else if (chunkType === CHUNK_BIN) bin = bytes.subarray(start, end);
      offset = end + padding(chunkLength);
    }

    if (!json || !bin || !json.meshes?.length || !json.accessors || !json.bufferViews) return bytes;

    const appended = [];
    let appendedLength = 0;
    let touched = false;

    for (const mesh of json.meshes) {
      for (const primitive of mesh.primitives ?? []) {
        const mode = primitive.mode ?? MODE_TRIANGLES;
        if (mode !== MODE_TRIANGLES || primitive.indices === undefined) continue;

        const accessor = json.accessors[primitive.indices];
        if (!accessor || accessor.bufferView === undefined) continue;

        const componentSize = COMPONENT_SIZE[accessor.componentType];
        if (!componentSize || accessor.count % 3 !== 0) continue;

        const bufferView = json.bufferViews[accessor.bufferView];
        if (!bufferView) continue;

        const readStart = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
        const source = Buffer.from(bin.subarray(readStart, readStart + accessor.count * componentSize));

        const readAt = (i) =>
          componentSize === 1 ? source.readUInt8(i) : componentSize === 2 ? source.readUInt16LE(i * 2) : source.readUInt32LE(i * 4);

        const doubled = Buffer.alloc(accessor.count * 2 * componentSize);
        source.copy(doubled, 0);

        let cursor = accessor.count;
        const writeAt = (index, value) => {
          if (componentSize === 1) doubled.writeUInt8(value, index);
          else if (componentSize === 2) doubled.writeUInt16LE(value, index * 2);
          else doubled.writeUInt32LE(value, index * 4);
        };

        for (let i = 0; i < accessor.count; i += 3) {
          writeAt(cursor, readAt(i));
          writeAt(cursor + 1, readAt(i + 2));
          writeAt(cursor + 2, readAt(i + 1));
          cursor += 3;
        }

        const alignment = (componentSize - ((bin.byteLength + appendedLength) % componentSize)) % componentSize;
        if (alignment > 0) {
          appended.push(Buffer.alloc(alignment));
          appendedLength += alignment;
        }

        json.bufferViews.push({ buffer: 0, byteOffset: bin.byteLength + appendedLength, byteLength: doubled.length });
        accessor.bufferView = json.bufferViews.length - 1;
        accessor.byteOffset = 0;
        accessor.count *= 2;

        appended.push(doubled);
        appendedLength += doubled.length;
        touched = true;
      }
    }

    if (!touched) return bytes;

    const newBin = Buffer.concat([Buffer.from(bin), ...appended]);
    if (json.buffers?.[0]) json.buffers[0].byteLength = newBin.length;
    return repackage(json, newBin);
  } catch {
    return bytes;
  }
}

function repackage(json, bin) {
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
