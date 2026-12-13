import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthContext } from './authContext.js'
import { sessionExpiredEvent } from './sessionEvents.js'
import { apiBase } from './apiBase.js'

class AuthRequestError extends Error {
  constructor(message, status = 0, fieldErrors = {}, code = '') {
    super(message)
    this.name = 'AuthRequestError'
    this.status = status
    this.fieldErrors = fieldErrors
    this.code = code
  }
}

function fieldErrorsFrom(payload) {
  const fieldErrors = payload?.fieldErrors || payload?.errors
  if (fieldErrors && !Array.isArray(fieldErrors) && typeof fieldErrors === 'object') {
    return Object.fromEntries(
      Object.entries(fieldErrors).map(([field, value]) => [
        field,
        Array.isArray(value) ? value.join(' ') : String(value),
      ]),
    )
  }

  if (Array.isArray(payload?.issues)) {
    return Object.fromEntries(
      payload.issues
        .filter((issue) => issue?.path?.length && issue?.message)
        .map((issue) => [issue.path[0], issue.message]),
    )
  }

  return {}
}

function messageFrom(payload, fallback) {
  if (typeof payload?.message === 'string') return payload.message
  if (typeof payload?.error === 'string') return payload.error
  if (typeof payload?.error?.message === 'string') return payload.error.message
  return fallback
}

async function requestAuth(path, options = {}) {
  let response
  try {
    response = await fetch(`${apiBase}/api/auth/${path}`, {
      credentials: 'include',
      headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
      method: options.method || 'GET',
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
  } catch {
    throw new AuthRequestError('Unable to reach the server. Check your connection and try again.')
  }

  let payload = null
  try {
    payload = await response.json()
  } catch {
    // Successful logout responses may intentionally have no JSON body.
  }

  if (!response.ok) {
    throw new AuthRequestError(
      messageFrom(payload, 'The request could not be completed. Please try again.'),
      response.status,
      fieldErrorsFrom(payload),
      payload?.code || '',
    )
  }

  return { payload, status: response.status }
}

function userFrom(payload) {
  const candidate = payload?.user || payload?.data?.user || payload?.data || payload
  if (!candidate || !['user', 'admin'].includes(candidate.role)) return null
  return candidate
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sessionError, setSessionError] = useState('')

  const checkSession = useCallback(async (showLoading) => {
    if (showLoading) setLoading(true)
    try {
      const { payload } = await requestAuth('me')
      const currentUser = userFrom(payload)
      if (!currentUser) {
        throw new AuthRequestError('The session response did not contain a valid user.')
      }
      setSessionError('')
      setUser(currentUser)
      return currentUser
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        setSessionError(error.message === 'Not signed in.' ? '' : 'Your session ended or could not be verified. Sign in again to continue.')
        setUser(null)
        return null
      }
      setUser(null)
      setSessionError(error.message || 'Unable to verify your session.')
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  const refreshSession = useCallback(() => checkSession(false), [checkSession])

  // Session state updates after /me resolves, not synchronously in this effect.
  // oxlint-disable react/set-state-in-effect
  useEffect(() => {
    checkSession(false)
  }, [checkSession])
  useEffect(() => {
    function expireSession() {
      setUser(null)
      setSessionError('Your session ended or could not be verified. Sign in again to continue.')
    }
    window.addEventListener(sessionExpiredEvent, expireSession)
    return () => window.removeEventListener(sessionExpiredEvent, expireSession)
  }, [])
  // oxlint-enable react/set-state-in-effect

  const login = useCallback(async (credentials) => {
    await requestAuth('login', {
      method: 'POST',
      body: credentials,
    })
    let currentUser
    try {
      const { payload } = await requestAuth('me')
      currentUser = userFrom(payload)
    } catch (error) {
      if (error.status === 401) {
        throw new AuthRequestError(
          'Your browser blocked the sign-in cookie. Allow cookies for NaGotcha and sign in again.',
          401,
        )
      }
      throw error
    }
    if (!currentUser) {
      throw new AuthRequestError('Sign-in succeeded, but the server did not return an authenticated session.')
    }
    setSessionError('')
    setUser(currentUser)
    return currentUser
  }, [])

  const register = useCallback(async (details) => {
    const { payload } = await requestAuth('register', {
      method: 'POST',
      body: details,
    })
    return payload
  }, [])

  const verifyEmail = useCallback(async (details) => {
    await requestAuth('verify-email', {
      method: 'POST',
      body: details,
    })
    const { payload } = await requestAuth('me')
    const currentUser = userFrom(payload)
    if (!currentUser) {
      throw new AuthRequestError('Email verification did not return an authenticated user.')
    }
    setUser(currentUser)
    setSessionError('')
    return currentUser
  }, [])

  const resendVerification = useCallback(async (details) => {
    const { payload } = await requestAuth('resend-verification', {
      method: 'POST',
      body: details,
    })
    return payload
  }, [])

  const forgotPassword = useCallback(async (details) => {
    const { payload } = await requestAuth('forgot-password', {
      method: 'POST',
      body: details,
    })
    return payload
  }, [])

  const resetPassword = useCallback(async (details) => {
    const { payload } = await requestAuth('reset-password', {
      method: 'POST',
      body: details,
    })
    return payload
  }, [])

  const logout = useCallback(async () => {
    await requestAuth('logout', { method: 'POST' })
    setUser(null)
    setSessionError('')
  }, [])

  const value = useMemo(() => ({
    user,
    loading,
    sessionError,
    login,
    register,
    verifyEmail,
    resendVerification,
    forgotPassword,
    resetPassword,
    logout,
    refreshSession,
  }), [
    user,
    loading,
    sessionError,
    login,
    register,
    verifyEmail,
    resendVerification,
    forgotPassword,
    resetPassword,
    logout,
    refreshSession,
  ])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
