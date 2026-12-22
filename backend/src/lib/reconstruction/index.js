/**
 * Provider registry + result download. Ported from Room Lens lib/reconstruction/index.ts.
 * Author: Muhammad Hashir Javed
 */
import { unzipSync } from 'fflate';
import { kiriProvider, kiriFeaturelessProvider } from './kiri.js';
import { meshyProvider } from './meshy.js';
import { ReconstructionError } from './types.js';

const providers = {
  kiri: kiriProvider,
  'kiri-featureless': kiriFeaturelessProvider,
  meshy: meshyProvider,
};

/** Techniques a shop owner may pick per scan. Explicit allow-list so a request
 *  body can never name an arbitrary provider. */
export const SELECTABLE_PROVIDERS = ['kiri', 'kiri-featureless'];
export function isSelectableProvider(value) {
  return typeof value === 'string' && SELECTABLE_PROVIDERS.includes(value);
}

/** The configured provider. Defaults to KIRI (true photogrammetry). */
export function getProvider(name) {
  const key = (name ?? process.env.RECONSTRUCTION_PROVIDER ?? 'kiri').toLowerCase();
  const provider = providers[key];
  if (!provider) throw new ReconstructionError(`Unknown reconstruction provider "${key}".`, key);
  return provider;
}

const MAX_RESULT_BYTES = 250 * 1024 * 1024;

async function fetchBounded(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download the result (HTTP ${response.status}).`);

  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > MAX_RESULT_BYTES) throw new Error('The finished model is larger than the 250MB ceiling.');

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_RESULT_BYTES) throw new Error('The finished model is larger than the 250MB ceiling.');
  return bytes;
}

/** Downloads a finished result and returns raw .glb bytes. KIRI delivers a zip
 *  (mesh + textures + licence), unpacked here; Meshy returns the file directly. */
export async function downloadModel(url, { isArchive }) {
  const bytes = await fetchBounded(url);
  if (!isArchive) return bytes;

  const entries = unzipSync(bytes);
  const glbName = Object.keys(entries).find((name) => name.toLowerCase().endsWith('.glb'));
  if (!glbName) {
    throw new Error(`The archive contained no .glb file (found: ${Object.keys(entries).join(', ') || 'nothing'}).`);
  }
  return entries[glbName];
}
