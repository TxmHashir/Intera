/**
 * Small HTTP helpers: a typed error and an async route wrapper.
 * Author: Muhammad Hashir Javed
 */

/** An error carrying an HTTP status, so controllers can `throw new HttpError(404, ...)`. */
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Wraps an async route handler so a rejected promise reaches Express's error
 *  middleware instead of hanging the request. */
export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
