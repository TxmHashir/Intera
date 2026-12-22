/**
 * Typed-ish helpers per resource, built on the api client.
 * Author: Muhammad Hashir Javed
 */
import { api } from './client.js'

export const authApi = {
  me: () => api.get('/api/auth/me'),
  login: (email, password) => api.post('/api/auth/login', { email, password }),
  register: (email, password) => api.post('/api/auth/register', { email, password }),
  logout: () => api.post('/api/auth/logout'),
}

export const shopApi = {
  mine: () => api.get('/api/shop'),
  create: (data) => api.post('/api/shop', data),
  update: (data) => api.patch('/api/shop', data),
}

export const productApi = {
  list: () => api.get('/api/products'),
  get: (id) => api.get(`/api/products/${id}`),
  create: (form) => api.postForm('/api/products', form),
  update: (id, form) => api.patchForm(`/api/products/${id}`, form),
  remove: (id) => api.del(`/api/products/${id}`),
  // Reconstruction pipeline
  uploadPhotos: (id, form) => api.postForm(`/api/products/${id}/photos`, form),
  clearPhotos: (id) => api.del(`/api/products/${id}/photos`),
  process: (id, mode) => api.post(`/api/products/${id}/process`, mode ? { mode } : {}),
  status: (id) => api.get(`/api/products/${id}/status`),
}

export const sessionApi = {
  issue: (productId) => api.post('/api/sessions', { productId }),
  list: () => api.get('/api/sessions'),
  renew: (code) => api.post(`/api/sessions/${code}/renew`),
}

export const dashboardApi = {
  get: () => api.get('/api/dashboard'),
}

export const billingApi = {
  plans: () => api.get('/api/billing/plans'),
  mine: () => api.get('/api/billing'),
  checkout: (planId) => api.post('/api/billing/checkout', { planId }),
}

export const wearableApi = {
  list: () => api.get('/api/wearables'),
  create: (form) => api.postForm('/api/wearables', form),
  update: (id, form) => api.patchForm(`/api/wearables/${id}`, form),
  remove: (id) => api.del(`/api/wearables/${id}`),
}

export const bodyScanApi = {
  // form carries: image (Blob), heightCm, optional bbox
  scan: (form) => api.postForm('/api/body-scan', form),
  capability: () => api.get('/api/body-scan'),
}

export const viewApi = {
  byCode: (code) => api.get(`/api/view/${encodeURIComponent(code)}`),
}
