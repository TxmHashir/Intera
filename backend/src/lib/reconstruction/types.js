/**
 * Provider-agnostic interface to a photo-to-3D reconstruction service.
 *
 * Two services are implemented and they are NOT interchangeable:
 *   KIRI Engine  true photogrammetry. 20–300 photos, measured geometry. What a
 *                furniture shop scanning real stock needs.
 *   Meshy        generative image-to-3D. ≤4 images, infers a plausible shape
 *                rather than measuring one — dimensions are not trustworthy.
 *
 * A provider is a plain object { name, minPhotos, maxPhotos, createJob, getStatus }.
 *   createJob(photos: {path,url}[]) -> { providerJobId }
 *   getStatus(providerJobId) -> JobStatus, one of:
 *     { state:'processing', progress? }
 *     { state:'succeeded', glbUrl, usdzUrl, isArchive }
 *     { state:'failed', message }
 *
 * Author: Muhammad Hashir Javed
 */
export class ReconstructionError extends Error {
  constructor(message, provider) {
    super(message);
    this.name = 'ReconstructionError';
    this.provider = provider;
  }
}
