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

/**
 * Bearer-token auth for native (Capacitor) builds.
 *
 * In a browser the httpOnly `intera_token` cookie is the real credential and
 * this is unused. Inside a native WebView, cross-site cookies to a remote API
 * are unreliable (WKWebView/ITP in particular), so the backend also returns the
 * JWT in login/register response bodies. We stash it in localStorage (which
 * persists in the WebView) and send it as `Authorization: Bearer <token>`,
 * which the backend's auth middleware already accepts. Harmless on web.
 */
const TOKEN_KEY = 'intera_token'
let authToken = null
try { authToken = localStorage.getItem(TOKEN_KEY) } catch { /* no storage */ }

function setToken(token) {
  authToken = token || null
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch { /* ignore */ }
}

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message)
    this.status = status
    this.body = body || {}
  }
}

async function request(method, path, { json, form } = {}) {
  const opts = { method, credentials: 'include', headers: {} }
  if (authToken) opts.headers['Authorization'] = `Bearer ${authToken}`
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

  // Capture the JWT from login/register so later requests carry it as a Bearer
  // header (native builds); drop it when the user logs out.
  if (body && typeof body.token === 'string') setToken(body.token)
  if (path === '/api/auth/logout') setToken(null)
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
