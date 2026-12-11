import { notifySessionExpired } from './sessionEvents.js'
import { apiBase } from './apiBase.js'

async function adminRequest(path, { method = 'GET', body, signal } = {}) {
  let response
  try {
    response = await fetch(`${apiBase}${path}`, {
      credentials: 'include',
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error('Unable to reach the server. Check your connection and try again.')
  }

  let payload = null
  try {
    payload = await response.json()
  } catch {
    // The fallback below handles non-JSON error responses.
  }
  if (!response.ok) {
    if (response.status === 401) notifySessionExpired()
    const error = new Error(payload?.message || 'The request could not be completed.')
    error.status = response.status
    error.code = payload?.code
    error.fieldErrors = payload?.fieldErrors || {}
    throw error
  }
  return payload
}
function queryString(params) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && String(value).trim()) {
      query.set(key, String(value).trim())
    }
  }
  return query.toString()
}

export const adminApi = {
  listItems: (params, signal) => {
    const query = queryString(params)
    return adminRequest(`/api/admin/items${query ? `?${query}` : ''}`, { signal })
  },
  getItem: (id, signal) => adminRequest(
    `/api/admin/items/${encodeURIComponent(id)}`,
    { signal },
  ),
  reviewItem: (id, decision, reason = '') => adminRequest(
    `/api/admin/items/${encodeURIComponent(id)}/review`,
    { method: 'PATCH', body: { decision, reason } },
  ),
  listClaims: (params, signal) => {
    const query = queryString(params)
    return adminRequest(`/api/admin/claims${query ? `?${query}` : ''}`, { signal })
  },
  getClaim: (id, signal) => adminRequest(
    `/api/admin/claims/${encodeURIComponent(id)}`,
    { signal },
  ),
  reviewClaim: (id, decision, note = '') => adminRequest(
    `/api/admin/claims/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: { decision, note } },
  ),
  completeHandover: (itemId) => adminRequest(
    `/api/admin/items/${encodeURIComponent(itemId)}/return`,
    { method: 'PATCH', body: { confirmed: true } },
  ),
  getStats: (signal) => adminRequest('/api/admin/stats', { signal }),
  listUsers: (params, signal) => {
    const query = queryString(params)
    return adminRequest(`/api/admin/users${query ? `?${query}` : ''}`, { signal })
  },
  getUser: (id, signal) => adminRequest(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { signal },
  ),
  createUser: (account) => adminRequest('/api/admin/users', {
    method: 'POST', body: account,
  }),
  updateUser: (id, account) => adminRequest(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: account },
  ),
  restoreUser: (id) => adminRequest(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: { restore: true } },
  ),
  deleteUser: (id) => adminRequest(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  ),
}

