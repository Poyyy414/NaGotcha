async function adminRequest(path, { method = 'GET', body, signal } = {}) {
  let response
  try {
    response = await fetch(path, {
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
}
