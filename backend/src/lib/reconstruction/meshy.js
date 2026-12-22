/**
 * Meshy multi-image-to-3D adapter. Ported from Room Lens lib/reconstruction/meshy.ts.
 * Meshy fetches the image URLs itself, so they must be reachable from the public
 * internet (signed storage URLs on a public origin — not localhost).
 * Author: Muhammad Hashir Javed
 */
import { ReconstructionError } from './types.js';

const BASE_URL = 'https://api.meshy.ai/openapi/v1/multi-image-to-3d';

function apiKey() {
  const key = process.env.MESHY_API_KEY;
  if (!key) throw new ReconstructionError('MESHY_API_KEY is not set.', 'meshy');
  return key;
}

export const meshyProvider = {
  name: 'meshy',
  minPhotos: 1,
  maxPhotos: 4,

  async createJob(photos) {
    const response = await fetch(BASE_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image_urls: photos.slice(0, 4).map((p) => p.url),
        should_texture: true,
        enable_pbr: true,
        target_formats: ['glb', 'usdz'],
      }),
    });

    const payload = await response.json();
    if (!response.ok || !payload.result) {
      throw new ReconstructionError(payload.message ?? 'Meshy rejected the request.', 'meshy');
    }
    return { providerJobId: payload.result };
  },

  async getStatus(providerJobId) {
    const response = await fetch(`${BASE_URL}/${encodeURIComponent(providerJobId)}`, {
      headers: { Authorization: `Bearer ${apiKey()}` },
      cache: 'no-store',
    });
    if (!response.ok) throw new ReconstructionError(`Status check failed (HTTP ${response.status}).`, 'meshy');

    const task = await response.json();
    if (task.status === 'FAILED' || task.status === 'CANCELED') {
      return { state: 'failed', message: task.task_error?.message ?? 'Meshy could not build this model.' };
    }
    if (task.status !== 'SUCCEEDED') return { state: 'processing', progress: task.progress };

    const glbUrl = task.model_urls?.glb;
    if (!glbUrl) return { state: 'failed', message: 'Finished without producing a .glb file.' };
    return { state: 'succeeded', glbUrl, usdzUrl: task.model_urls?.usdz ?? null, isArchive: false };
  },
};
