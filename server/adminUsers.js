import { Router } from 'express'
import bcrypt from 'bcrypt'
import { requireAdmin, requireAuth } from './auth.js'
import { supabase } from './supabase.js'

const router = Router()
const pageSize = 15
const adminUserColumns = 'user_id, full_name, email, role, email_verified, session_version, created_at, deleted_at'
const roles = new Set(['user', 'admin'])

// The last-admin check and the following mutation must run as one serialized
// operation in this API process. This closes the concurrent-request gap without
// changing the database schema.
let mutationQueue = Promise.resolve()

router.use(requireAuth, requireAdmin)

function serializeMutation(task) {
  const result = mutationQueue.then(task, task)
  mutationQueue = result.catch(() => undefined)
  return result
}

function positivePage(value) {
  const text = value === undefined ? '1' : String(value)
  const page = Number(text)
  return /^\d+$/.test(text) && Number.isSafeInteger(page) && page >= 1 ? page : null
}

function validId(value) {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value))
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function validEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function validName(value) {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
  return { name, valid: name.length >= 2 && name.length <= 120 }
}

function passwordError(password) {
  if (typeof password !== 'string' || Array.from(password).length < 8) {
    return 'Password must be at least 8 characters.'
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return 'Password must be no more than 72 bytes.'
  }
  return ''
}

function likePattern(value) {
  return `%${value.replace(/[\\%_]/g, (character) => `\\${character}`)}%`
}

function orFilterValue(value) {
  return likePattern(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function publicAdminUser(user, counts) {
  return {
    user_id: user.user_id,
    full_name: user.full_name,
    email: user.email,
    role: user.role,
    email_verified: Boolean(user.email_verified),
    created_at: user.created_at,
    deleted_at: user.deleted_at,
    status: user.deleted_at ? 'deleted' : 'active',
    ...(counts ? { related_records: counts } : {}),
  }
}

function duplicateEmailError(error) {
  return error?.code === '23505' || /users_email/i.test(error?.message || '')
}

async function findUser(id) {
  return supabase.from('users').select(adminUserColumns).eq('user_id', id).maybeSingle()
}

async function emailOwner(email, exceptId = null) {
  let query = supabase
    .from('users')
    .select('user_id')
    .ilike('email', email.replace(/[\\%_]/g, (character) => `\\${character}`))
  if (exceptId !== null) query = query.neq('user_id', exceptId)
  return query.limit(1).maybeSingle()
}

async function countActiveAdmins() {
  return supabase
    .from('users')
    .select('user_id', { count: 'exact', head: true })
    .eq('role', 'admin')
    .is('deleted_at', null)
}

function databaseFailure(res, operation, error) {
  console.error(`${operation} failed:`, error?.code || 'unknown')
  return res.status(500).json({ message: 'The user request could not be completed. Please try again.' })
}

router.get('/', async (req, res) => {
  const search = typeof req.query.q === 'string' ? req.query.q.trim().replace(/\s+/g, ' ') : ''
  const role = typeof req.query.role === 'string' ? req.query.role.trim() : 'all'
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'active'
  const page = positivePage(req.query.page)
  const fieldErrors = {}

  if (search.length > 100) fieldErrors.q = 'Use 100 characters or fewer.'
  if (!['all', 'user', 'admin'].includes(role)) fieldErrors.role = 'Choose all, user, or admin.'
  if (!['all', 'active', 'deleted'].includes(status)) {
    fieldErrors.status = 'Choose active, deleted, or all.'
  }
  if (!page) fieldErrors.page = 'Page must be a positive whole number.'
  if (Object.keys(fieldErrors).length) {
    return res.status(400).json({ message: 'Check the user filters and try again.', fieldErrors })
  }

  const from = (page - 1) * pageSize
  let query = supabase.from('users').select(adminUserColumns, { count: 'exact' })
  if (search) {
    const pattern = orFilterValue(search)
    query = query.or(`full_name.ilike."${pattern}",email.ilike."${pattern}"`)
  }
  if (role !== 'all') query = query.eq('role', role)
  if (status === 'active') query = query.is('deleted_at', null)
  if (status === 'deleted') query = query.not('deleted_at', 'is', null)

  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .order('user_id', { ascending: false })
    .range(from, from + pageSize - 1)

  if (error) return databaseFailure(res, 'Loading admin users', error)
  const total = count || 0
  return res.json({
    users: (data || []).map((user) => publicAdminUser(user)),
    pagination: {
      page,
      page_size: pageSize,
      total,
      total_pages: Math.ceil(total / pageSize),
    },
  })
})

router.get('/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ message: 'User not found.' })
  const [{ data, error }, reports, claims] = await Promise.all([
    findUser(req.params.id),
    supabase.from('items').select('item_id', { count: 'exact', head: true })
      .eq('reporter_id', req.params.id),
    supabase.from('claims').select('claim_id', { count: 'exact', head: true })
      .eq('claimant_id', req.params.id),
  ])
  const countError = reports.error || claims.error
  if (error || countError) return databaseFailure(res, 'Loading an admin user', error || countError)
  if (!data) return res.status(404).json({ message: 'User not found.' })
  return res.json({
    user: publicAdminUser(data, {
      reports: reports.count || 0,
      claims: claims.count || 0,
    }),
  })
})

router.post('/', async (req, res) => {
  const allowed = new Set(['full_name', 'email', 'password', 'role'])
  const fieldErrors = {}
  for (const field of Object.keys(req.body || {})) {
    if (!allowed.has(field)) fieldErrors[field] = 'This field is not accepted.'
  }
  const { name: fullName, valid: nameIsValid } = validName(req.body?.full_name)
  const email = normalizeEmail(req.body?.email)
  const password = req.body?.password
  const role = typeof req.body?.role === 'string' ? req.body.role.trim() : ''
  if (!nameIsValid) fieldErrors.full_name = 'Enter a name between 2 and 120 characters.'
  if (!validEmail(email)) fieldErrors.email = 'Enter a valid email address.'
  const passwordMessage = passwordError(password)
  if (passwordMessage) fieldErrors.password = passwordMessage
  if (!roles.has(role)) fieldErrors.role = 'Choose user or admin.'
  if (Object.keys(fieldErrors).length) {
    return res.status(400).json({ message: 'Check the account details and try again.', fieldErrors })
  }

  return serializeMutation(async () => {
    const existing = await emailOwner(email)
    if (existing.error) return databaseFailure(res, 'Checking an admin-created user email', existing.error)
    if (existing.data) {
      return res.status(409).json({
        code: 'EMAIL_EXISTS',
        message: 'That email is already used by an active or deleted account.',
        fieldErrors: { email: 'Use a different email address.' },
      })
    }

    let passwordHash
    try {
      passwordHash = await bcrypt.hash(password, 12)
    } catch {
      return res.status(500).json({ message: 'The password could not be secured. Please try again.' })
    }
    const { data, error } = await supabase.from('users').insert({
      full_name: fullName,
      email,
      password_hash: passwordHash,
      role,
      email_verified: true,
      session_version: 0,
    }).select(adminUserColumns).single()
    if (duplicateEmailError(error)) {
      return res.status(409).json({
        code: 'EMAIL_EXISTS',
        message: 'That email is already used by an active or deleted account.',
        fieldErrors: { email: 'Use a different email address.' },
      })
    }
    if (error) return databaseFailure(res, 'Creating an admin-managed user', error)
    return res.status(201).json({ user: publicAdminUser(data) })
  })
})

router.patch('/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ message: 'User not found.' })
  const allowed = new Set(['full_name', 'email', 'role', 'restore'])
  const fieldErrors = {}
  for (const field of Object.keys(req.body || {})) {
    if (!allowed.has(field)) fieldErrors[field] = 'This field is not accepted.'
  }
  const restoring = req.body?.restore === true
  if ('restore' in (req.body || {}) && req.body.restore !== true) {
    fieldErrors.restore = 'Restore must be confirmed.'
  }
  if (restoring && Object.keys(req.body || {}).some((field) => field !== 'restore')) {
    fieldErrors.restore = 'Restore the account separately before editing it.'
  }

  let fullName = ''
  let email = ''
  let role = ''
  if (!restoring) {
    const nameResult = validName(req.body?.full_name)
    fullName = nameResult.name
    email = normalizeEmail(req.body?.email)
    role = typeof req.body?.role === 'string' ? req.body.role.trim() : ''
    if (!nameResult.valid) fieldErrors.full_name = 'Enter a name between 2 and 120 characters.'
    if (!validEmail(email)) fieldErrors.email = 'Enter a valid email address.'
    if (!roles.has(role)) fieldErrors.role = 'Choose user or admin.'
  }
  if (Object.keys(fieldErrors).length) {
    return res.status(400).json({ message: 'Check the account details and try again.', fieldErrors })
  }

  return serializeMutation(async () => {
    const current = await findUser(req.params.id)
    if (current.error) return databaseFailure(res, 'Loading a user before update', current.error)
    if (!current.data) return res.status(404).json({ message: 'User not found.' })

    if (restoring) {
      if (!current.data.deleted_at) {
        return res.status(409).json({ code: 'USER_ACTIVE', message: 'This account is already active.' })
      }
      const { data, error } = await supabase.from('users').update({
        deleted_at: null,
        session_version: Number(current.data.session_version || 0) + 1,
      }).eq('user_id', req.params.id).not('deleted_at', 'is', null)
        .select(adminUserColumns).maybeSingle()
      if (error) return databaseFailure(res, 'Restoring a user', error)
      if (!data) return res.status(409).json({ message: 'The account was already restored. Refreshing will show its latest status.' })
      return res.json({ user: publicAdminUser(data) })
    }

    if (current.data.deleted_at) {
      return res.status(409).json({
        code: 'USER_DELETED',
        message: 'Restore this deleted account before editing it.',
      })
    }
    if (String(current.data.user_id) === String(req.user.user_id) && current.data.role === 'admin' && role !== 'admin') {
      return res.status(403).json({
        code: 'SELF_DEMOTION_BLOCKED',
        message: 'You cannot demote your own administrator account.',
      })
    }
    if (current.data.role === 'admin' && role !== 'admin') {
      const admins = await countActiveAdmins()
      if (admins.error) return databaseFailure(res, 'Checking active administrators', admins.error)
      if ((admins.count || 0) <= 1) {
        return res.status(409).json({
          code: 'LAST_ADMIN',
          message: 'The last active administrator cannot be demoted.',
        })
      }
    }
    const existing = await emailOwner(email, req.params.id)
    if (existing.error) return databaseFailure(res, 'Checking an updated user email', existing.error)
    if (existing.data) {
      return res.status(409).json({
        code: 'EMAIL_EXISTS',
        message: 'That email is already used by an active or deleted account.',
        fieldErrors: { email: 'Use a different email address.' },
      })
    }

    const invalidatesSession = current.data.email !== email || current.data.role !== role
    const update = { full_name: fullName, email, role }
    if (invalidatesSession) update.session_version = Number(current.data.session_version || 0) + 1
    const { data, error } = await supabase.from('users').update(update)
      .eq('user_id', req.params.id).is('deleted_at', null)
      .select(adminUserColumns).maybeSingle()
    if (duplicateEmailError(error)) {
      return res.status(409).json({
        code: 'EMAIL_EXISTS',
        message: 'That email is already used by an active or deleted account.',
        fieldErrors: { email: 'Use a different email address.' },
      })
    }
    if (error) return databaseFailure(res, 'Updating an admin-managed user', error)
    if (!data) return res.status(409).json({ message: 'This account changed. Refresh and try again.' })
    return res.json({ user: publicAdminUser(data) })
  })
})

router.delete('/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ message: 'User not found.' })
  return serializeMutation(async () => {
    const current = await findUser(req.params.id)
    if (current.error) return databaseFailure(res, 'Loading a user before deletion', current.error)
    if (!current.data) return res.status(404).json({ message: 'User not found.' })
    if (current.data.deleted_at) {
      return res.status(409).json({ code: 'USER_DELETED', message: 'This account is already deleted.' })
    }
    if (String(current.data.user_id) === String(req.user.user_id)) {
      return res.status(403).json({
        code: 'SELF_DELETE_BLOCKED',
        message: 'You cannot delete your own administrator account.',
      })
    }
    if (current.data.role === 'admin') {
      const admins = await countActiveAdmins()
      if (admins.error) return databaseFailure(res, 'Checking active administrators', admins.error)
      if ((admins.count || 0) <= 1) {
        return res.status(409).json({
          code: 'LAST_ADMIN',
          message: 'The last active administrator cannot be deleted.',
        })
      }
    }
    const { data, error } = await supabase.from('users').update({
      deleted_at: new Date().toISOString(),
      session_version: Number(current.data.session_version || 0) + 1,
    }).eq('user_id', req.params.id).is('deleted_at', null)
      .select(adminUserColumns).maybeSingle()
    if (error) return databaseFailure(res, 'Soft-deleting an admin-managed user', error)
    if (!data) return res.status(409).json({ message: 'This account changed. Refresh and try again.' })
    return res.json({ user: publicAdminUser(data) })
  })
})

export default router
