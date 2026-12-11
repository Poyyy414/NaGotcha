import { Router } from 'express'
import { v2 as cloudinary } from 'cloudinary'
import { requireAdmin, requireAuth } from './auth.js'
import { supabase } from './supabase.js'

const router = Router()
const pageSize = 15
const claimColumns = `
  claim_id, item_id, claimant_id, proof_description, status, reviewed_by,
  review_note, created_at, reviewed_at,
  item:items!claims_item_id_fkey(
    item_id, title, description, category, location_text, item_date,
    report_type, status, image_name, handed_over_by, handed_over_at,
    handover_admin:users!items_handed_over_by_fkey(full_name, deleted_at)
  ),
  claimant:users!claims_claimant_id_fkey(full_name, email, deleted_at),
  reviewer:users!claims_reviewed_by_fkey(full_name, deleted_at)
`

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
})

router.use(requireAuth, requireAdmin)

function relatedRecord(value) {
  return Array.isArray(value) ? value[0] : value
}

function adminClaim(claim, { includeProof = true } = {}) {
  const item = relatedRecord(claim.item) || {}
  const claimant = relatedRecord(claim.claimant) || {}
  const reviewer = relatedRecord(claim.reviewer)
  const handoverAdmin = relatedRecord(item.handover_admin)
  const result = {
    claim_id: claim.claim_id,
    item_id: claim.item_id,
    status: claim.status,
    review_note: claim.review_note,
    created_at: claim.created_at,
    reviewed_at: claim.reviewed_at,
    claimant: {
      name: claimant.deleted_at ? 'Deleted user' : (claimant.full_name || 'Unknown community member'),
      email: claimant.deleted_at ? 'Account deleted' : (claimant.email || 'Email unavailable'),
    },
    reviewer_label: reviewer?.deleted_at
      ? 'Deleted administrator'
      : (reviewer?.full_name || (claim.reviewed_by ? 'Administrator' : null)),
    item: {
      item_id: item.item_id,
      title: item.title,
      description: item.description,
      category: item.category,
      location_text: item.location_text,
      item_date: item.item_date,
      report_type: item.report_type,
      status: item.status,
      photo_url: item.image_name
        ? cloudinary.url(item.image_name, { secure: true })
        : null,
      handover: item.status === 'returned' ? {
        recorded_by: handoverAdmin?.deleted_at
          ? 'Deleted administrator'
          : (handoverAdmin?.full_name || 'Administrator'),
        recorded_at: item.handed_over_at,
      } : null,
    },
  }
  if (includeProof) result.proof_description = claim.proof_description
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

async function findClaim(claimId) {
  return supabase
    .from('claims')
    .select(claimColumns)
    .eq('claim_id', claimId)
    .maybeSingle()
}

function rpcConflict(error, patterns) {
  return error?.code === 'P0001' && patterns.some((pattern) => pattern.test(error.message || ''))
}

router.get('/claims', async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'pending'
  const page = positivePage(req.query.page)
  const fieldErrors = {}
  if (!['pending', 'approved', 'rejected', 'all'].includes(status)) {
    fieldErrors.status = 'Choose pending, approved, rejected, or all.'
  }
  if (!page) fieldErrors.page = 'Page must be a positive whole number.'
  if (Object.keys(fieldErrors).length) {
    return res.status(400).json({ message: 'Check the filters and try again.', fieldErrors })
  }

  const from = (page - 1) * pageSize
  let query = supabase.from('claims').select(claimColumns, { count: 'exact' })
  if (status !== 'all') query = query.eq('status', status)
  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .order('claim_id', { ascending: false })
    .range(from, from + pageSize - 1)

  if (error) {
    console.error('Loading admin claims failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load claims. Please try again.' })
  }

  const total = count || 0
  return res.json({
    claims: (data || []).map((claim) => adminClaim(claim, { includeProof: false })),
    pagination: {
      page,
      page_size: pageSize,
      total,
      total_pages: Math.ceil(total / pageSize),
    },
  })
})

router.get('/claims/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ message: 'Claim not found.' })
  const { data, error } = await findClaim(req.params.id)
  if (error) {
    console.error('Loading admin claim failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load this claim. Please try again.' })
  }
  if (!data) return res.status(404).json({ message: 'Claim not found.' })
  return res.json({ claim: adminClaim(data) })
})

router.patch('/claims/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ message: 'Claim not found.' })
  const fieldErrors = {}
  const allowedFields = new Set(['decision', 'note'])
  for (const field of Object.keys(req.body || {})) {
    if (!allowedFields.has(field)) fieldErrors[field] = 'This field is not accepted.'
  }
  const decision = typeof req.body?.decision === 'string' ? req.body.decision.trim() : ''
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : ''
  if (!['approved', 'rejected'].includes(decision)) {
    fieldErrors.decision = 'Choose approve or reject.'
  }
  if (decision === 'rejected' && !note) {
    fieldErrors.note = 'Enter a reason for rejecting this claim.'
  } else if (note.length > 300) {
    fieldErrors.note = 'Use 300 characters or fewer.'
  }
  if (Object.keys(fieldErrors).length) {
    return res.status(400).json({
      message: 'Check the claim decision and try again.',
      fieldErrors,
    })
  }

  const { error } = await supabase.rpc('review_claim', {
    p_claim: Number(req.params.id),
    p_admin: req.user.user_id,
    p_decision: decision,
    p_note: note || null,
  })
  if (error) {
    if (rpcConflict(error, [/claim is not pending/i, /item is not active/i])) {
      return res.status(409).json({
        code: 'CLAIM_REVIEW_CONFLICT',
        message: 'Another administrator already decided this claim, or the item is no longer active. The list will be refreshed.',
      })
    }
    console.error('Reviewing claim failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not review this claim. Please try again.' })
  }

  const { data, error: reloadError } = await findClaim(req.params.id)
  if (reloadError || !data) {
    console.error('Reloading reviewed claim failed:', reloadError?.code || 'not-found')
    return res.status(500).json({ message: 'The decision was saved, but the claim could not be reloaded.' })
  }
  return res.json({ claim: adminClaim(data) })
})

router.patch('/items/:id/return', async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ message: 'Item not found.' })
  const unexpectedFields = Object.keys(req.body || {}).filter((field) => field !== 'confirmed')
  if (unexpectedFields.length || req.body?.confirmed !== true) {
    return res.status(400).json({
      message: 'Confirm that the physical handover happened before recording the return.',
      fieldErrors: { confirmed: 'Offline handover confirmation is required.' },
    })
  }

  const { error } = await supabase.rpc('complete_handover', {
    p_item: Number(req.params.id),
    p_admin: req.user.user_id,
  })
  if (error) {
    if (rpcConflict(error, [/item needs to be active with an approved claim/i])) {
      return res.status(409).json({
        code: 'HANDOVER_CONFLICT',
        message: 'The item must still be active and have an approved claim. Its latest state will be refreshed.',
      })
    }
    console.error('Completing item handover failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not record the handover. Please try again.' })
  }

  const { data, error: itemError } = await supabase
    .from('items')
    .select('item_id, status, handed_over_at, handover_admin:users!items_handed_over_by_fkey(full_name, deleted_at)')
    .eq('item_id', req.params.id)
    .maybeSingle()
  if (itemError || !data) {
    console.error('Reloading returned item failed:', itemError?.code || 'not-found')
    return res.status(500).json({ message: 'The handover was recorded, but the item could not be reloaded.' })
  }
  const recorder = relatedRecord(data.handover_admin)
  return res.json({
    item: {
      item_id: data.item_id,
      status: data.status,
      handover: {
        recorded_by: recorder?.deleted_at ? 'Deleted administrator' : (recorder?.full_name || 'Administrator'),
        recorded_at: data.handed_over_at,
      },
    },
  })
})

router.get('/stats', async (req, res) => {
  const results = await Promise.all([
    supabase.from('items').select('item_id', { count: 'exact', head: true }),
    supabase.from('items').select('item_id', { count: 'exact', head: true })
      .eq('status', 'active').eq('review_status', 'pending'),
    supabase.from('claims').select('claim_id', { count: 'exact', head: true })
      .eq('status', 'pending'),
    supabase.from('items').select('item_id', { count: 'exact', head: true })
      .eq('status', 'active').eq('report_type', 'found'),
    supabase.from('items').select('item_id', { count: 'exact', head: true })
      .eq('status', 'returned'),
  ])
  const failed = results.find((result) => result.error)
  if (failed) {
    console.error('Loading admin dashboard stats failed:', failed.error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load dashboard statistics. Please try again.' })
  }
  const [reports, pendingReports, pendingClaims, activeFound, returned] = results
  return res.json({
    stats: {
      total_reports: reports.count || 0,
      pending_reports: pendingReports.count || 0,
      pending_claims: pendingClaims.count || 0,
      active_found_items: activeFound.count || 0,
      returned_items: returned.count || 0,
    },
  })
})

export default router
