import assert from 'node:assert/strict'
import test from 'node:test'

const apiBase = (process.env.TEST_API_URL || 'http://localhost:5000').replace(/\/$/, '')

async function api(path, options = {}) {
  try {
    const response = await fetch(`${apiBase}${path}`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
      ...options,
    })
    const text = await response.text()
    let body = null
    if (text) {
      try {
        body = JSON.parse(text)
      } catch {
        body = text
      }
    }
    return { response, body }
  } catch (error) {
    throw new Error(
      `Could not reach ${apiBase}. Start the server first or set TEST_API_URL. ${error.message}`,
      { cause: error },
    )
  }
}

function collectKeys(value, keys = new Set()) {
  if (Array.isArray(value)) {
    for (const entry of value) collectKeys(entry, keys)
  } else if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      keys.add(key)
      collectKeys(entry, keys)
    }
  }
  return keys
}

test('health endpoint responds successfully', async () => {
  const { response, body } = await api('/api/health')
  assert.equal(response.status, 200)
  assert.deepEqual(body, { ok: true })
})

test('unknown API routes return a JSON 404', async () => {
  const { response, body } = await api('/api/does-not-exist')
  assert.equal(response.status, 404)
  assert.equal(body?.message, 'API route not found.')
})

test('protected and admin endpoints reject a logged-out request', async (t) => {
  const paths = [
    '/api/auth/me',
    '/api/items/mine',
    '/api/claims/mine',
    '/api/profile',
    '/api/admin/items',
    '/api/admin/claims',
    '/api/admin/users',
    '/api/admin/stats',
  ]

  for (const path of paths) {
    await t.test(path, async () => {
      const { response } = await api(path)
      assert.equal(response.status, 401)
    })
  }
})

test('public Browse response does not expose private account or claim fields', async () => {
  const { response, body } = await api('/api/items?page=1')
  assert.equal(response.status, 200)
  assert.ok(Array.isArray(body?.items))

  const returnedKeys = collectKeys(body)
  const forbiddenKeys = [
    'password_hash',
    'email',
    'claimant_id',
    'proof_description',
    'review_note',
    'reviewed_by',
    'session_version',
  ]
  for (const key of forbiddenKeys) {
    assert.equal(returnedKeys.has(key), false, `Public response exposed ${key}`)
  }
})
