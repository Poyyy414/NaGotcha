import { Router } from 'express'
import { v2 as cloudinary } from 'cloudinary'
import { requireAdmin, requireAuth } from './auth.js'
import { supabase } from './supabase.js'
import { isItemCategory } from '../shared/itemCategories.mjs'

const router = Router()
const pageSize = 15
const adminItemColumns = `
  item_id, reporter_id, title, description, category, location_text, item_date,
  report_type, status, image_name, created_at, review_status, reviewed_by,
  reviewed_at, review_note,
  reporter:users!items_reporter_id_fkey(full_name, email, deleted_at)
`

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
})

router.use(requireAuth, requireAdmin)

function adminItem(item) {
  const reporter = Array.isArray(item.reporter) ? item.reporter[0] : item.reporter
  return {
    item_id: item.item_id,
    title: item.title,
    description: item.description,
    category: item.category,
    location_text: item.location_text,
    item_date: item.item_date,
    report_type: item.report_type,
    status: item.status,
    created_at: item.created_at,
    review_status: item.review_status,
    review_note: item.review_note,
    reviewed_at: item.reviewed_at,
    photo_url: item.image_name
      ? cloudinary.url(item.image_name, { secure: true })
      : null,
    reporter: {
      name: reporter?.deleted_at ? 'Deleted user' : (reporter?.full_name || 'Unknown community member'),
      email: reporter?.deleted_at ? 'Account deleted' : (reporter?.email || 'Email unavailable'),
    },
  }
}

function positivePage(value) {
  const text = value === undefined ? '1' : String(value)
  const page = Number(text)
  return /^\d+$/.test(text) && Number.isSafeInteger(page) && page >= 1 ? page : null
}

async function findAdminItem(itemId) {
  return supabase
    .from('items')
    .select(adminItemColumns)
    .eq('item_id', itemId)
    .maybeSingle()
}

router.get('/', async (req, res) => {
  const reviewStatus = typeof req.query.review_status === 'string'
    ? req.query.review_status.trim()
    : 'pending'
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : ''
  const page = positivePage(req.query.page)
  const errors = {}

  if (!['pending', 'approved', 'rejected', 'all'].includes(reviewStatus)) {
    errors.review_status = 'Choose pending, approved, rejected, or all.'
  }
  if (category && !isItemCategory(category)) {
    errors.category = 'Choose a category from the list.'
  }
  if (!page) errors.page = 'Page must be a positive whole number.'
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Check the filters and try again.', fieldErrors: errors })
  }

  const from = (page - 1) * pageSize
  let query = supabase
    .from('items')
    .select(adminItemColumns, { count: 'exact' })
    .eq('status', 'active')
  if (reviewStatus !== 'all') query = query.eq('review_status', reviewStatus)
  if (category) query = query.eq('category', category)

  const [listResult, pendingResult] = await Promise.all([
    query
      .order('created_at', { ascending: false })
      .order('item_id', { ascending: false })
      .range(from, from + pageSize - 1),
    supabase
      .from('items')
      .select('item_id', { count: 'exact', head: true })
      .eq('status', 'active')
      .eq('review_status', 'pending'),
  ])

  if (listResult.error || pendingResult.error) {
    console.error(
      'Loading admin item reports failed:',
      listResult.error?.code || pendingResult.error?.code || 'unknown',
    )
    return res.status(500).json({ message: 'Could not load item reports. Please try again.' })
  }

  const total = listResult.count || 0
  return res.json({
    items: (listResult.data || []).map(adminItem),
    stats: { pending_reports: pendingResult.count || 0 },
    pagination: {
      page,
      page_size: pageSize,
      total,
      total_pages: Math.ceil(total / pageSize),
    },
  })
})

router.get('/:id', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(404).json({ message: 'Item report not found.' })
  }
  const { data, error } = await findAdminItem(req.params.id)
  if (error) {
    console.error('Loading admin item report failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load this report. Please try again.' })
  }
  if (!data) return res.status(404).json({ message: 'Item report not found.' })
  return res.json({ item: adminItem(data) })
})

router.patch('/:id/review', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(404).json({ message: 'Item report not found.' })
  }

  const allowedFields = new Set(['decision', 'reason'])
  const fieldErrors = {}
  for (const field of Object.keys(req.body || {})) {
    if (!allowedFields.has(field)) fieldErrors[field] = 'This field is not accepted.'
  }

  const decision = typeof req.body?.decision === 'string' ? req.body.decision.trim() : ''
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : ''
  if (!['approved', 'rejected'].includes(decision)) {
    fieldErrors.decision = 'Choose approve or reject.'
  }
  if (decision === 'rejected' && !reason) {
    fieldErrors.reason = 'Enter a reason for rejecting this report.'
  } else if (reason.length > 300) {
    fieldErrors.reason = 'Use 300 characters or fewer.'
  }
  if (Object.keys(fieldErrors).length) {
    return res.status(400).json({
      message: 'Check the review decision and try again.',
      fieldErrors,
    })
  }

  const { error } = await supabase.rpc('review_item', {
    p_item: Number(req.params.id),
    p_admin: req.user.user_id,
    p_decision: decision,
    p_note: decision === 'rejected' ? reason : null,
  })

  if (error) {
    const alreadyReviewed = error.code === 'P0001' &&
      /not waiting for review/i.test(error.message || '')
    if (alreadyReviewed) {
      return res.status(409).json({
        code: 'ALREADY_REVIEWED',
        message: 'Another administrator already reviewed this report. Refreshing the queue will show its latest status.',
      })
    }
    console.error('Reviewing item report failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not review this report. Please try again.' })
  }

  const { data, error: findError } = await findAdminItem(req.params.id)
  if (findError || !data) {
    console.error('Reloading reviewed item report failed:', findError?.code || 'not-found')
    return res.status(500).json({ message: 'The review was saved, but the report could not be reloaded.' })
  }
  return res.json({ item: adminItem(data) })
})

export default router
