/**
 * Thin fetch wrapper around the Intera backend.
 *
 * Every request sends cookies (credentials: 'include') so the httpOnly JWT auth
 * cookie rides along. Errors from the API ({ error, ... }) are thrown as
 * ApiError with the server's message, so callers can show it directly.
 *
 * Author: Muhammad Hashir Javed
 */
const BASE = import.meta.env.VITE_API_URL || ''

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message)
    this.status = status
    this.body = body || {}
  }
}

async function request(method, path, { json, form } = {}) {
  const opts = { method, credentials: 'include', headers: {} }
  if (form) {
    opts.body = form // FormData — let the browser set the multipart boundary
  } else if (json !== undefined) {
    opts.headers['Content-Type'] = 'application/json'
    opts.body = JSON.stringify(json)
  }

  let res
  try {
    res = await fetch(`${BASE}${path}`, opts)
  } catch {
    throw new ApiError('Could not reach the server. Is the backend running?', 0)
  }

  let body = null
  const ct = res.headers.get('content-type') || ''
  if (ct.includes('application/json')) {
    try { body = await res.json() } catch { body = null }
  }

  if (!res.ok) {
    throw new ApiError(body?.error || `Request failed (${res.status})`, res.status, body)
  }
  return body
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, json) => request('POST', path, { json }),
  patch: (path, json) => request('PATCH', path, { json }),
  del: (path) => request('DELETE', path),
  postForm: (path, form) => request('POST', path, { form }),
  patchForm: (path, form) => request('PATCH', path, { form }),
}
