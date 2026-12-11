import { Router } from 'express'
import bcrypt from 'bcrypt'
import { issueSession, requireAuth } from './auth.js'
import { supabase } from './supabase.js'

const router = Router()
const passwordWindowMs = 15 * 60 * 1000
const passwordAttemptLimit = 5
const passwordAttempts = new Map()

router.use(requireAuth)

function publicProfile(user, counts) {
  return {
    full_name: user.full_name,
    email: user.email,
    role: user.role,
    member_since: user.created_at,
    counts: {
      reports: counts.reports || 0,
      claims: counts.claims || 0,
    },
  }
}

function passwordError(password) {
  if (typeof password !== 'string' || Array.from(password).length < 8) {
    return 'New password must be at least 8 characters.'
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return 'New password must be no more than 72 bytes.'
  }
  return ''
}

function attemptKey(req) {
  return `${req.user.user_id}:${req.ip || 'unknown'}`
}

function attemptState(req) {
  const key = attemptKey(req)
  const now = Date.now()
  const existing = passwordAttempts.get(key)
  if (!existing || existing.resetAt <= now) {
    const fresh = { count: 0, resetAt: now + passwordWindowMs }
    passwordAttempts.set(key, fresh)
    return fresh
  }
  return existing
}

function recordFailedAttempt(req) {
  const state = attemptState(req)
  state.count += 1
  passwordAttempts.set(attemptKey(req), state)
}

function clearAttempts(req) {
  passwordAttempts.delete(attemptKey(req))
}

async function loadProfile(userId) {
  const [account, reports, claims] = await Promise.all([
    supabase.from('users')
      .select('full_name, email, role, created_at')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .maybeSingle(),
    supabase.from('items').select('item_id', { count: 'exact', head: true })
      .eq('reporter_id', userId),
    supabase.from('claims').select('claim_id', { count: 'exact', head: true })
      .eq('claimant_id', userId),
  ])
  return { account, reports, claims }
}

router.get('/', async (req, res) => {
  const { account, reports, claims } = await loadProfile(req.user.user_id)
  const error = account.error || reports.error || claims.error
  if (error) {
    console.error('Loading profile failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load your profile. Please try again.' })
  }
  if (!account.data) return res.status(401).json({ message: 'Session is no longer valid.' })
  return res.json({
    profile: publicProfile(account.data, {
      reports: reports.count,
      claims: claims.count,
    }),
  })
})

router.patch('/', async (req, res) => {
  const unexpected = Object.keys(req.body || {}).filter((field) => field !== 'full_name')
  const fullName = typeof req.body?.full_name === 'string'
    ? req.body.full_name.trim().replace(/\s+/g, ' ')
    : ''
  const fieldErrors = {}
  for (const field of unexpected) fieldErrors[field] = 'This field is not accepted.'
  if (fullName.length < 2 || fullName.length > 100) {
    fieldErrors.full_name = 'Enter a name between 2 and 100 characters.'
  }
  if (Object.keys(fieldErrors).length) {
    return res.status(400).json({ message: 'Check your name and try again.', fieldErrors })
  }

  const { data, error } = await supabase.from('users')
    .update({ full_name: fullName })
    .eq('user_id', req.user.user_id)
    .is('deleted_at', null)
    .select('full_name, email, role, created_at')
    .maybeSingle()
  if (error) {
    console.error('Updating profile failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not update your profile. Please try again.' })
  }
  if (!data) return res.status(401).json({ message: 'Session is no longer valid.' })

  const counts = await Promise.all([
    supabase.from('items').select('item_id', { count: 'exact', head: true })
      .eq('reporter_id', req.user.user_id),
    supabase.from('claims').select('claim_id', { count: 'exact', head: true })
      .eq('claimant_id', req.user.user_id),
  ])
  if (counts.some((result) => result.error)) {
    return res.status(500).json({ message: 'Your name was saved, but the profile counts could not be reloaded.' })
  }
  return res.json({
    profile: publicProfile(data, { reports: counts[0].count, claims: counts[1].count }),
  })
})

router.post('/change-password', async (req, res) => {
  const allowed = new Set(['current_password', 'new_password', 'confirm_password'])
  const fieldErrors = {}
  for (const field of Object.keys(req.body || {})) {
    if (!allowed.has(field)) fieldErrors[field] = 'This field is not accepted.'
  }
  const currentPassword = req.body?.current_password
  const newPassword = req.body?.new_password
  const confirmation = req.body?.confirm_password
  if (typeof currentPassword !== 'string' || !currentPassword) {
    fieldErrors.current_password = 'Enter your current password.'
  }
  const newPasswordError = passwordError(newPassword)
  if (newPasswordError) fieldErrors.new_password = newPasswordError
  if (confirmation !== newPassword) fieldErrors.confirm_password = 'Passwords do not match.'
  if (Object.keys(fieldErrors).length) {
    return res.status(400).json({ message: 'Check the password fields and try again.', fieldErrors })
  }

  const attempts = attemptState(req)
  if (attempts.count >= passwordAttemptLimit) {
    const retryAfter = Math.max(1, Math.ceil((attempts.resetAt - Date.now()) / 1000))
    res.set('Retry-After', String(retryAfter))
    return res.status(429).json({
      message: 'Too many password attempts. Please wait before trying again.',
    })
  }

  const { data: account, error } = await supabase.from('users')
    .select('user_id, full_name, email, role, password_hash, session_version')
    .eq('user_id', req.user.user_id)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) {
    console.error('Password change account lookup failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not change your password. Please try again.' })
  }
  if (!account) return res.status(401).json({ message: 'Session is no longer valid.' })

  let currentMatches = false
  try {
    currentMatches = await bcrypt.compare(currentPassword, account.password_hash)
  } catch {
    return res.status(500).json({ message: 'Could not change your password. Please try again.' })
  }
  if (!currentMatches) {
    recordFailedAttempt(req)
    return res.status(400).json({
      message: 'The current password is incorrect.',
      fieldErrors: { current_password: 'The current password is incorrect.' },
    })
  }

  const samePassword = await bcrypt.compare(newPassword, account.password_hash)
  if (samePassword) {
    return res.status(400).json({
      message: 'Choose a password different from your current password.',
      fieldErrors: { new_password: 'New password must differ from the current password.' },
    })
  }

  let passwordHash
  try {
    passwordHash = await bcrypt.hash(newPassword, 12)
  } catch {
    return res.status(500).json({ message: 'Could not secure the new password. Please try again.' })
  }
  const nextSessionVersion = Number(account.session_version || 0) + 1
  const { data: updated, error: updateError } = await supabase.from('users')
    .update({ password_hash: passwordHash, session_version: nextSessionVersion })
    .eq('user_id', account.user_id)
    .eq('session_version', account.session_version || 0)
    .is('deleted_at', null)
    .select('user_id, full_name, email, role, session_version')
    .maybeSingle()
  if (updateError) {
    console.error('Password change update failed:', updateError.code || 'unknown')
    return res.status(500).json({ message: 'Could not change your password. Please try again.' })
  }
  if (!updated) {
    return res.status(409).json({ message: 'Your session changed. Refresh the page and try again.' })
  }

  clearAttempts(req)
  issueSession(res, updated)
  return res.json({ message: 'Password changed. Other signed-in sessions have been ended.' })
})

export default router
