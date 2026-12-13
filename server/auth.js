import { Router } from 'express'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { supabase } from './supabase.js'
import { generateOtp, hashIp, hashOtp, sendOtpEmail } from './emailOtp.js'

const router = Router()
const cookieName = 'nagotcha_session'
const sessionDurationMs = 7 * 24 * 60 * 60 * 1000
const usesCrossSiteCookie = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true'
const otpDurationMs = 10 * 60 * 1000
const genericForgotMessage = 'If an account exists for this email, we sent a code.'
const jwtSecret = process.env.JWT_SECRET

if (!jwtSecret) {
  throw new Error('Missing JWT_SECRET')
}

const cookieOptions = {
  httpOnly: true,
  secure: usesCrossSiteCookie,
  sameSite: usesCrossSiteCookie ? 'none' : 'lax',
  partitioned: usesCrossSiteCookie,
  path: '/',
  maxAge: sessionDurationMs,
}

function publicUser(user) {
  return {
    user_id: user.user_id,
    full_name: user.full_name,
    email: user.email,
    role: user.role,
  }
}

export function issueSession(res, user) {
  const token = jwt.sign(
    { sub: String(user.user_id), sv: user.session_version || 0 },
    jwtSecret,
    { expiresIn: '7d' },
  )
  res.cookie(cookieName, token, cookieOptions)
}

function clearSession(res) {
  res.clearCookie(cookieName, {
    httpOnly: true,
    secure: usesCrossSiteCookie,
    sameSite: usesCrossSiteCookie ? 'none' : 'lax',
    partitioned: usesCrossSiteCookie,
    path: '/',
  })
}

function invalidBody(res, errors) {
  return res.status(400).json({
    message: 'Please correct the highlighted fields.',
    fieldErrors: errors,
  })
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function validEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function passwordErrors(password) {
  const errors = {}
  if (typeof password !== 'string' || Array.from(password).length < 8) {
    errors.password = 'Password must be at least 8 characters'
  } else if (Buffer.byteLength(password, 'utf8') > 72) {
    errors.password = 'Password must be no more than 72 bytes.'
  }
  return errors
}

function otpRequestError(status) {
  if (status === 'cooldown') {
    return { statusCode: 429, message: 'Please wait before requesting another code.' }
  }
  if (status === 'email_limit' || status === 'ip_limit') {
    return { statusCode: 429, message: 'Too many code requests. Please try again later.' }
  }
  return null
}

async function createOtpChallenge(email, purpose, ip) {
  const code = generateOtp()
  const { data, error } = await supabase.rpc('create_auth_otp', {
    p_email: email,
    p_purpose: purpose,
    p_code_hash: hashOtp(code),
    p_expires_at: new Date(Date.now() + otpDurationMs).toISOString(),
    p_ip_hash: hashIp(ip),
  })

  if (error) {
    console.error('OTP challenge database request failed:', error.code || 'unknown')
    return { error: true }
  }

  const result = Array.isArray(data) ? data[0] : data
  return {
    status: result?.result || 'unknown',
    retryAfterSeconds: result?.retry_after_seconds || 60,
    code,
  }
}

async function consumeOtp(email, purpose, code) {
  const { data, error } = await supabase.rpc('consume_auth_otp', {
    p_email: email,
    p_purpose: purpose,
    p_code_hash: hashOtp(code),
  })

  if (error) {
    console.error('OTP verification database request failed:', error.code || 'unknown')
    return null
  }
  return data
}

async function findActiveUser(email, columns) {
  return supabase
    .from('users')
    .select(columns)
    .eq('email', email)
    .is('deleted_at', null)
    .maybeSingle()
}

export async function requireAuth(req, res, next) {
  const token = req.cookies?.[cookieName]
  if (!token) return res.status(401).json({ message: 'Not signed in.' })

  let claims
  try {
    claims = jwt.verify(token, jwtSecret)
  } catch {
    clearSession(res)
    return res.status(401).json({ message: 'Session is invalid or expired.' })
  }
  if (!claims || typeof claims !== 'object' || !claims.sub) {
    clearSession(res)
    return res.status(401).json({ message: 'Session is invalid or expired.' })
  }

  const { data: user, error } = await supabase
    .from('users')
    .select('user_id, full_name, email, role, email_verified, session_version')
    .eq('user_id', claims.sub)
    .is('deleted_at', null)
    .maybeSingle()

  if (error) {
    console.error('Authentication lookup failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Unable to verify your session right now.' })
  }
  if (
    !user ||
    !user.email_verified ||
    Number(claims.sv || 0) !== Number(user.session_version || 0)
  ) {
    clearSession(res)
    return res.status(401).json({ message: 'Session is no longer valid.' })
  }

  req.user = user
  return next()
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Not signed in.' })
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Administrator access is required.' })
  }
  return next()
}

export async function optionalAuth(req, res, next) {
  const token = req.cookies?.[cookieName]
  if (!token) return next()

  let claims
  try {
    claims = jwt.verify(token, jwtSecret)
  } catch {
    clearSession(res)
    return next()
  }
  if (!claims || typeof claims !== 'object' || !claims.sub) {
    clearSession(res)
    return next()
  }

  const { data: user, error } = await supabase
    .from('users')
    .select('user_id, full_name, email, role, email_verified, session_version')
    .eq('user_id', claims.sub)
    .is('deleted_at', null)
    .maybeSingle()

  if (error) {
    console.error('Optional authentication lookup failed:', error.code || 'unknown')
    return next()
  }
  if (
    !user ||
    !user.email_verified ||
    Number(claims.sv || 0) !== Number(user.session_version || 0)
  ) {
    clearSession(res)
    return next()
  }

  req.user = user
  return next()
}

async function deliverChallenge(email, purpose, ip) {
  const challenge = await createOtpChallenge(email, purpose, ip)
  if (challenge.error) return { error: 'database' }

  const rateLimitError = otpRequestError(challenge.status)
  if (rateLimitError) return { error: 'rate_limit', ...rateLimitError }
  if (challenge.status !== 'created') return { error: 'database' }

  return { code: challenge.code, retryAfterSeconds: challenge.retryAfterSeconds }
}

async function sendChallengeEmail(email, code, purpose) {
  try {
    await sendOtpEmail(email, code, purpose)
    return true
  } catch (error) {
    console.error(
      'OTP email delivery failed:',
      error instanceof Error ? error.message : 'Unknown email delivery error.',
    )
    return false
  }
}

router.post('/register', async (req, res) => {
  const { full_name, email, password } = req.body || {}
  const name = typeof full_name === 'string' ? full_name.trim() : ''
  const normalizedEmail = normalizeEmail(email)
  const errors = {}

  if (!name || name.length > 120) {
    errors.full_name = 'Enter a name between 1 and 120 characters.'
  }
  if (!validEmail(normalizedEmail)) {
    errors.email = 'Enter a valid email address.'
  }
  Object.assign(errors, passwordErrors(password))
  if (Object.keys(errors).length) return invalidBody(res, errors)

  const { data: existingUser, error: lookupError } = await findActiveUser(
    normalizedEmail,
    'user_id, email_verified',
  )
  if (lookupError) {
    console.error('Registration account lookup failed:', lookupError.code || 'unknown')
    return res.status(500).json({
      message: 'Unable to create the account right now.',
      code: 'REGISTRATION_LOOKUP_FAILED',
    })
  }
  if (existingUser) {
    return res.status(409).json({
      message: existingUser.email_verified
        ? 'An account with this email already exists.'
        : 'An account exists, but its email still needs verification.',
      code: existingUser.email_verified ? 'EMAIL_EXISTS' : 'EMAIL_NOT_VERIFIED',
    })
  }

  const challenge = await deliverChallenge(normalizedEmail, 'signup', req.ip)
  if (challenge.error) {
    return res.status(challenge.statusCode || 500).json({
      message: challenge.message || 'Unable to start email verification right now.',
      retryAfterSeconds: challenge.retryAfterSeconds,
    })
  }

  const password_hash = await bcrypt.hash(password, 12)
  const { data: user, error } = await supabase
    .from('users')
    .insert({
      full_name: name,
      email: normalizedEmail,
      password_hash,
      role: 'user',
      email_verified: false,
    })
    .select('user_id, full_name, email, role')
    .single()

  if (error?.code === '23505') {
    return res.status(409).json({ message: 'An account with this email already exists.' })
  }
  if (error) {
    console.error('Registration database request failed:', error.code || 'unknown')
    return res.status(500).json({
      message: 'Unable to create the account right now.',
      code: 'REGISTRATION_DATABASE_FAILED',
    })
  }

  const sent = await sendChallengeEmail(normalizedEmail, challenge.code, 'signup')
  if (!sent) {
    return res.status(502).json({
      message: 'Your account was created, but the verification email could not be sent. Resend a code to continue.',
      code: 'VERIFICATION_EMAIL_FAILED',
      email: normalizedEmail,
    })
  }

  return res.status(201).json({
    verificationRequired: true,
    email: normalizedEmail,
    resendAfterSeconds: 60,
  })
})

router.post('/verify-email', async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  const code = typeof req.body?.code === 'string' ? req.body.code : ''
  const errors = {}
  if (!validEmail(email)) errors.email = 'Enter a valid email address.'
  if (!/^\d{6}$/.test(code)) errors.code = 'Enter the 6-digit code from your email.'
  if (Object.keys(errors).length) return invalidBody(res, errors)

  const { data: user, error: userError } = await findActiveUser(
    email,
    'user_id, full_name, email, role, email_verified, session_version',
  )
  if (userError) {
    console.error('Email verification account lookup failed:', userError.code || 'unknown')
    return res.status(500).json({ message: 'Unable to verify your email right now.' })
  }
  if (!user || user.email_verified) {
    return res.status(400).json({ message: 'This verification code is invalid or expired.' })
  }

  const result = await consumeOtp(email, 'signup', code)
  if (!result) return res.status(500).json({ message: 'Unable to verify your email right now.' })
  if (result !== 'valid') {
    const message = result === 'attempts_exhausted'
      ? 'Too many incorrect codes. Request a new code.'
      : result === 'expired'
        ? 'This code has expired. Request a new one.'
        : 'This verification code is invalid.'
    return res.status(result === 'attempts_exhausted' ? 429 : 400).json({ message })
  }

  const { data: verifiedUser, error: updateError } = await supabase
    .from('users')
    .update({ email_verified: true })
    .eq('user_id', user.user_id)
    .is('deleted_at', null)
    .select('user_id, full_name, email, role, session_version')
    .maybeSingle()

  if (updateError || !verifiedUser) {
    console.error('Email verification update failed:', updateError?.code || 'account unavailable')
    return res.status(500).json({ message: 'Unable to complete email verification right now.' })
  }

  issueSession(res, verifiedUser)
  return res.json({ user: publicUser(verifiedUser) })
})

router.post('/resend-verification', async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  if (!validEmail(email)) {
    return invalidBody(res, { email: 'Enter a valid email address.' })
  }

  const challenge = await createOtpChallenge(email, 'signup', req.ip)
  if (challenge.error) {
    return res.status(500).json({ message: 'Unable to process the request right now.' })
  }

  const { data: user, error } = await findActiveUser(
    email,
    'user_id, email_verified',
  )
  if (error) {
    console.error('Verification resend account lookup failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Unable to process the request right now.' })
  }

  if (challenge.status === 'created' && user && !user.email_verified) {
    const sent = await sendChallengeEmail(email, challenge.code, 'signup')
    if (!sent) {
      return res.status(502).json({ message: 'The email could not be sent. Please try again later.' })
    }
  }

  return res.json({
    message: 'If an unverified account exists for this email, we sent a code.',
    resendAfterSeconds: challenge.retryAfterSeconds || 60,
  })
})

router.post('/login', async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  const password = req.body?.password
  const errors = {}
  if (!validEmail(email)) errors.email = 'Enter a valid email address.'
  if (!password) errors.password = 'Enter your password.'
  else Object.assign(errors, passwordErrors(password))
  if (Object.keys(errors).length) return invalidBody(res, errors)

  const { data: user, error } = await findActiveUser(
    email,
    'user_id, full_name, email, role, password_hash, email_verified, session_version',
  )
  if (error) {
    console.error('Login database request failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Unable to sign in right now.' })
  }

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ message: 'Email or password is incorrect.' })
  }
  if (!user.email_verified) {
    return res.status(403).json({
      message: 'Verify your email before signing in.',
      code: 'EMAIL_NOT_VERIFIED',
    })
  }

  issueSession(res, user)
  return res.json({ user: publicUser(user) })
})

router.post('/forgot-password', async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  if (!validEmail(email)) {
    return invalidBody(res, { email: 'Enter a valid email address.' })
  }

  const challenge = await createOtpChallenge(email, 'password_reset', req.ip)
  if (challenge.error) {
    return res.status(500).json({ message: 'Unable to process the request right now.' })
  }

  const { data: user, error } = await findActiveUser(
    email,
    'user_id, email_verified',
  )
  if (error) {
    console.error('Password reset account lookup failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Unable to process the request right now.' })
  }

  if (challenge.status === 'created' && user?.email_verified) {
    const sent = await sendChallengeEmail(email, challenge.code, 'password_reset')
    if (!sent) {
      return res.status(502).json({ message: 'Unable to process the request right now.' })
    }
  }

  return res.json({
    message: genericForgotMessage,
    resendAfterSeconds: challenge.retryAfterSeconds || 60,
  })
})

router.post('/reset-password', async (req, res) => {
  const email = normalizeEmail(req.body?.email)
  const code = typeof req.body?.code === 'string' ? req.body.code : ''
  const password = req.body?.password
  const errors = {}
  if (!validEmail(email)) errors.email = 'Enter a valid email address.'
  if (!/^\d{6}$/.test(code)) errors.code = 'Enter the 6-digit code from your email.'
  Object.assign(errors, passwordErrors(password))
  if (Object.keys(errors).length) return invalidBody(res, errors)

  const { data: user, error: lookupError } = await findActiveUser(
    email,
    'user_id, email_verified, session_version',
  )
  if (lookupError) {
    console.error('Password reset account lookup failed:', lookupError.code || 'unknown')
    return res.status(500).json({ message: 'Unable to reset the password right now.' })
  }
  if (!user || !user.email_verified) {
    return res.status(400).json({ message: 'This reset code is invalid or expired.' })
  }

  const result = await consumeOtp(email, 'password_reset', code)
  if (!result) return res.status(500).json({ message: 'Unable to reset the password right now.' })
  if (result !== 'valid') {
    const message = result === 'attempts_exhausted'
      ? 'Too many incorrect codes. Request a new code.'
      : result === 'expired'
        ? 'This code has expired. Request a new one.'
        : 'This reset code is invalid.'
    return res.status(result === 'attempts_exhausted' ? 429 : 400).json({ message })
  }

  const password_hash = await bcrypt.hash(password, 12)
  const { data: updatedUser, error: updateError } = await supabase
    .from('users')
    .update({
      password_hash,
      session_version: (user.session_version || 0) + 1,
    })
    .eq('user_id', user.user_id)
    .is('deleted_at', null)
    .select('user_id')
    .maybeSingle()

  if (updateError || !updatedUser) {
    console.error('Password reset update failed:', updateError?.code || 'account unavailable')
    return res.status(500).json({ message: 'Unable to reset the password right now.' })
  }

  return res.json({ message: 'Password reset. You can now sign in with your new password.' })
})

router.post('/logout', (req, res) => {
  clearSession(res)
  return res.json({ message: 'Logged out.' })
})

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }))

export default router
