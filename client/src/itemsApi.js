import { notifySessionExpired } from './sessionEvents.js'
import { apiBase } from './apiBase.js'

function messageFrom(payload, fallback) {
  return typeof payload?.message === 'string' ? payload.message : fallback
}
function fieldErrorsFrom(payload) {
  if (!payload?.errors || typeof payload.errors !== 'object') return {}
  return Object.fromEntries(
    Object.entries(payload.errors).map(([field, message]) => [field, String(message)]),
  )
}

async function requestItems(path, { method = 'GET', body, signal } = {}) {
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  let response
  try {
    response = await fetch(`${apiBase}${path}`, {
      credentials: 'include',
      method,
      headers: body && !isFormData ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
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
    // Error responses without a JSON body use the fallback below.
  }

  if (!response.ok) {
    if (response.status === 401) notifySessionExpired()
    const error = new Error(messageFrom(payload, 'The request could not be completed.'))
    error.fieldErrors = fieldErrorsFrom(payload)
    error.status = response.status
    throw error
  }

  return payload
}

export const itemsApi = {
  list: (params, signal) => {
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params || {})) {
      if (value !== undefined && value !== null && String(value).trim()) {
        query.set(key, String(value).trim())
      }
    }
    const suffix = query.toString() ? `?${query}` : ''
    return requestItems(`/api/items${suffix}`, { signal })
  },
  create: (formData) => requestItems('/api/items', { method: 'POST', body: formData }),
  listMine: () => requestItems('/api/items/mine'),
  get: (id, signal) => requestItems(`/api/items/${encodeURIComponent(id)}`, { signal }),
  getMine: (id) => requestItems(`/api/items/mine/${encodeURIComponent(id)}`),
  update: (id, body) => requestItems(`/api/items/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
  submitClaim: (id, proofDescription) => requestItems(
    `/api/items/${encodeURIComponent(id)}/claims`,
    { method: 'POST', body: { proof_description: proofDescription } },
  ),
  listMyClaims: () => requestItems('/api/claims/mine'),
}

