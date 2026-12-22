/**
 * KIRI Engine adapter (photogrammetry + neural "featureless" mode).
 * Ported from Room Lens lib/reconstruction/kiri.ts.
 *
 * Verified parts (per Room Lens's notes): multipart upload under `imagesFiles`,
 * Bearer auth, envelope { code, msg, data:{serialize}, ok }. STATUS_PATH and
 * DOWNLOAD_PATH were NOT reachable when Room Lens was written — a wrong path
 * fails loud (404 → ReconstructionError on the product), not silently. Check
 * them against the Model section of docs.kiriengine.app before the first run.
 *
 * Author: Muhammad Hashir Javed
 */
import { ReconstructionError } from './types.js';

const BASE_URL = 'https://api.kiriengine.app/api/v1/open';
const UPLOAD_PATH = '/photo/image';
const FEATURELESS_UPLOAD_PATH = '/featureless/image';
const STATUS_PATH = '/model/getStatus'; // unverified — see header note
const DOWNLOAD_PATH = '/model/getModelZip'; // unverified — see header note

const PHOTO_FETCH_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 300_000;
const STATUS_TIMEOUT_MS = 20_000;
const PHOTO_FETCH_CONCURRENCY = 6;

// 0 processing, 1 failed, 2 success, 3 queued, 4 expired. Anything unrecognised
// is treated as still processing, so an unexpected code never publishes a model
// that does not exist.
const KIRI_STATUS = { processing: 0, failed: 1, success: 2, queued: 3, expired: 4 };

function apiKey() {
  const key = process.env.KIRI_API_KEY;
  if (!key) throw new ReconstructionError('KIRI_API_KEY is not set.', 'kiri');
  return key;
}

/** Downloads every photo (bounded concurrency), preserving input order. First
 *  failure rejects the whole batch — a photoset missing an image is not worth
 *  sending to a pipeline that needs full coverage. */
async function fetchPhotosInParallel(photos) {
  const blobs = new Array(photos.length);
  let cursor = 0;

  async function worker() {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= photos.length) return;

      const response = await fetch(photos[index].url, {
        signal: AbortSignal.timeout(PHOTO_FETCH_TIMEOUT_MS),
      }).catch(() => {
        throw new ReconstructionError(`Timed out reading photo ${index + 1} of ${photos.length}.`, 'kiri');
      });
      if (!response.ok) throw new ReconstructionError(`Could not read photo ${index + 1}.`, 'kiri');
      blobs[index] = await response.blob();
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(PHOTO_FETCH_CONCURRENCY, photos.length) }, worker),
  );
  return blobs;
}

function createKiriProvider(mode) {
  return {
    name: mode.name,
    minPhotos: 20, // KIRI rejects uploads below 20
    maxPhotos: 300,

    async createJob(photos) {
      const blobs = await fetchPhotosInParallel(photos);

      const form = new FormData();
      for (const [index, blob] of blobs.entries()) {
        form.append('imagesFiles', blob, `photo-${index}.jpg`);
      }
      form.append('fileFormat', 'glb');
      if (mode.tuned) {
        form.append('modelQuality', '0'); // 0 = high
        form.append('textureQuality', '1'); // 2K
        form.append('isMask', '1'); // isolate object from background
        form.append('textureSmoothing', '0');
      }

      const response = await fetch(`${BASE_URL}${mode.uploadPath}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey()}` },
        body: form,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      }).catch(() => {
        throw new ReconstructionError(
          `Timed out uploading ${photos.length} photos to KIRI after ${UPLOAD_TIMEOUT_MS / 1000}s.`,
          mode.name,
        );
      });

      const payload = await response.json();
      if (!response.ok || !payload.ok || !payload.data?.serialize) {
        throw new ReconstructionError(payload?.msg ?? 'Upload was rejected.', mode.name);
      }
      return { providerJobId: payload.data.serialize };
    },

    async getStatus(providerJobId) {
      const statusResponse = await fetch(
        `${BASE_URL}${STATUS_PATH}?serialize=${encodeURIComponent(providerJobId)}`,
        { headers: { Authorization: `Bearer ${apiKey()}` }, cache: 'no-store', signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) },
      ).catch(() => {
        throw new ReconstructionError('Timed out checking the scan status.', 'kiri');
      });

      if (!statusResponse.ok) {
        throw new ReconstructionError(
          `Status check failed (HTTP ${statusResponse.status}). Verify STATUS_PATH in lib/reconstruction/kiri.js.`,
          'kiri',
        );
      }

      const payload = await statusResponse.json();
      const status = payload.data?.status;

      if (status === KIRI_STATUS.failed) return { state: 'failed', message: 'The scan could not be reconstructed.' };
      if (status === KIRI_STATUS.expired) return { state: 'failed', message: 'The result expired before it was collected.' };
      if (status !== KIRI_STATUS.success) return { state: 'processing' };

      const downloadResponse = await fetch(
        `${BASE_URL}${DOWNLOAD_PATH}?serialize=${encodeURIComponent(providerJobId)}`,
        { headers: { Authorization: `Bearer ${apiKey()}` }, cache: 'no-store', signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) },
      ).catch(() => {
        throw new ReconstructionError('Timed out fetching the model download link.', 'kiri');
      });

      const download = await downloadResponse.json();
      if (!downloadResponse.ok || !download.data?.modelUrl) {
        throw new ReconstructionError(download?.msg ?? 'Finished, but no download link was returned.', 'kiri');
      }

      // KIRI delivers a zip (model + textures); link valid ~60 min, so fetch now.
      return { state: 'succeeded', glbUrl: download.data.modelUrl, usdzUrl: null, isArchive: true };
    },
  };
}

export const kiriProvider = createKiriProvider({ name: 'kiri', uploadPath: UPLOAD_PATH, tuned: true });
export const kiriFeaturelessProvider = createKiriProvider({
  name: 'kiri-featureless',
  uploadPath: FEATURELESS_UPLOAD_PATH,
  tuned: false,
});
