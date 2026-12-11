import { notifySessionExpired } from './sessionEvents.js'
import { apiBase } from './apiBase.js'

async function profileRequest(path = '', { method = 'GET', body, signal } = {}) {
  let response
  try {
    response = await fetch(`${apiBase}/api/profile${path}`, {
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
    // The fallback message below handles non-JSON errors.
  }
  if (!response.ok) {
    if (response.status === 401) notifySessionExpired()
    const error = new Error(payload?.message || 'The request could not be completed.')
    error.status = response.status
    error.fieldErrors = payload?.fieldErrors || {}
    throw error
  }
  return payload
}

export const profileApi = {
  get: (signal) => profileRequest('', { signal }),
  updateName: (fullName) => profileRequest('', {
    method: 'PATCH', body: { full_name: fullName },
  }),
  changePassword: (passwords) => profileRequest('/change-password', {
    method: 'POST', body: passwords,
  }),
}
