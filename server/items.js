import express from 'express'
import multer from 'multer'
import { v2 as cloudinary } from 'cloudinary'
import { optionalAuth, requireAuth } from './auth.js'
import { supabase } from './supabase.js'
import { isItemCategory } from '../shared/itemCategories.mjs'

const router = express.Router()
const imageMaxBytes = 5 * 1024 * 1024
const itemColumns =
  'item_id, reporter_id, title, description, category, location_text, item_date, report_type, status, image_name, created_at, review_status, reviewed_by, reviewed_at, review_note'
const browsePageSize = 12
const cloudName = process.env.CLOUDINARY_CLOUD_NAME

cloudinary.config({
  cloud_name: cloudName,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
})

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: imageMaxBytes, files: 1 },
})

function parsePhoto(req, res, next) {
  photoUpload.single('photo')(req, res, (error) => {
    if (!error) return next()
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'Photo must be 5 MB or smaller.' })
    }
    if (error instanceof multer.MulterError) {
      return res.status(400).json({ message: 'Only one photo can be attached.' })
    }
    console.error('Item photo parsing failed.')
    return res.status(400).json({ message: 'Photo upload could not be read.' })
  })
}

function detectImageMime(buffer) {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg'
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png'
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp'
  }
  return null
}

function validatePhoto(file) {
  if (!file) return null
  const detectedMime = detectImageMime(file.buffer)
  if (!detectedMime || detectedMime !== file.mimetype) {
    return 'Photo must be a valid JPEG, PNG, or WebP image.'
  }
  return null
}

function validateFields(
  body,
  { partial = false, allowStatus = false, existingCategory = '' } = {},
) {
  const allowedFields = new Set([
    'report_type',
    'title',
    'category',
    'description',
    'location_text',
    'item_date',
  ])
  const values = {}
  const errors = {}
  const limits = {
    title: 120,
    category: 80,
    description: 2000,
    location_text: 200,
  }

  for (const key of Object.keys(body)) {
    if (!allowedFields.has(key) && !(allowStatus && key === 'status')) {
      errors[key] = 'This field cannot be changed.'
    }
  }

  for (const field of allowedFields) {
    if (partial && !Object.prototype.hasOwnProperty.call(body, field)) continue
    const rawValue = body[field]
    const value = typeof rawValue === 'string' ? rawValue.trim() : ''
    if (!value) {
      errors[field] = 'This field is required.'
      continue
    }
    if (field === 'report_type' && value !== 'lost' && value !== 'found') {
      errors[field] = 'Choose lost or found.'
      continue
    }
    if (field === 'category' && !isItemCategory(value) && value !== existingCategory) {
      errors[field] = 'Choose a category from the list.'
      continue
    }
    if (field === 'item_date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        errors[field] = 'Enter a valid item date.'
        continue
      }
      const parsedDate = new Date(`${value}T00:00:00.000Z`)
      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== value
      ) {
        errors[field] = 'Enter a valid item date.'
        continue
      }
      if (value > new Date().toISOString().slice(0, 10)) {
        errors[field] = 'Item date cannot be in the future.'
        continue
      }
    }
    const unchangedLegacyCategory = field === 'category' &&
      value === existingCategory &&
      !isItemCategory(value)
    if (limits[field] && value.length > limits[field] && !unchangedLegacyCategory) {
      errors[field] = `Must be ${limits[field]} characters or fewer.`
      continue
    }
    values[field] = value
  }

  return { values, errors }
}

function imageUrl(publicId) {
  return publicId ? cloudinary.url(publicId, { secure: true }) : null
}

function withPhotoUrl(item) {
  if (item.image_name && !cloudName) return null
  return { ...item, photo_url: imageUrl(item.image_name) }
}

function publicItem(
  item,
  { pendingHandover = false, viewerId = null, viewerHasClaim = false, viewerCanClaim = false } = {},
) {
  if (item.image_name && !cloudName) return null
  const isReporter = viewerId !== null && String(viewerId) === String(item.reporter_id)
  const isPendingHandover = item.report_type === 'found' && pendingHandover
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
    photo_url: imageUrl(item.image_name),
    reporter_label: 'NCF community member',
    pending_handover: isPendingHandover,
    has_claim: viewerHasClaim,
    can_claim: Boolean(
      viewerCanClaim &&
      item.status === 'active' &&
      item.report_type === 'found' &&
      !isPendingHandover &&
      !viewerHasClaim &&
      !isReporter
    ),
    is_reporter: isReporter,
  }
}

async function approvedClaimItemIds(itemIds) {
  if (!itemIds.length) return { ids: new Set(), error: null }
  const { data, error } = await supabase
    .from('claims')
    .select('item_id')
    .in('item_id', itemIds)
    .eq('status', 'approved')
  return {
    ids: new Set((data || []).map((claim) => String(claim.item_id))),
    error,
  }
}

async function openClaimItemIds(itemIds) {
  if (!itemIds.length) return { ids: new Set(), error: null }
  const { data, error } = await supabase
    .from('claims')
    .select('item_id')
    .in('item_id', itemIds)
    .in('status', ['pending', 'approved'])
  return {
    ids: new Set((data || []).map((claim) => String(claim.item_id))),
    error,
  }
}

async function viewerClaimItemIds(itemIds, viewerId) {
  if (!itemIds.length || viewerId === null || viewerId === undefined) {
    return { ids: new Set(), error: null }
  }
  const { data, error } = await supabase
    .from('claims')
    .select('item_id')
    .in('item_id', itemIds)
    .eq('claimant_id', viewerId)
    .in('status', ['pending', 'approved'])
  return {
    ids: new Set((data || []).map((claim) => String(claim.item_id))),
    error,
  }
}

function queryText(value, maxLength) {
  if (value === undefined) return { value: '' }
  if (typeof value !== 'string') return { error: 'Use a single text value.' }
  const normalized = value.trim().replace(/\s+/g, ' ')
  if (normalized.length > maxLength) {
    return { error: `Use ${maxLength} characters or fewer.` }
  }
  return { value: normalized }
}

function likePattern(value) {
  return `%${value.replace(/[\\%_]/g, (character) => `\\${character}`)}%`
}

function orFilterValue(value) {
  return likePattern(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function userCanManage(user, item) {
  return user.role === 'admin' || String(user.user_id) === String(item.reporter_id)
}

function cloudinaryReady() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET,
  )
}

function uploadImage(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'nagotcha/items', resource_type: 'image' },
      (error, result) => {
        if (error) return reject(error)
        if (!result?.public_id) return reject(new Error('Cloudinary returned no public ID.'))
        return resolve(result)
      },
    )
    stream.end(buffer)
  })
}

async function removeImage(publicId) {
  if (!publicId) return
  const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' })
  if (result?.result !== 'ok' && result?.result !== 'not found') {
    throw new Error('Cloudinary did not confirm image removal.')
  }
}

async function findItem(itemId) {
  return supabase
    .from('items')
    .select(itemColumns)
    .eq('item_id', itemId)
    .maybeSingle()
}

router.get('/', optionalAuth, async (req, res) => {
  const search = queryText(req.query.q, 100)
  const category = queryText(req.query.category, 80)
  const location = queryText(req.query.location_text, 200)
  const reportType = typeof req.query.report_type === 'string' ? req.query.report_type.trim() : ''
  const pageText = req.query.page === undefined ? '1' : String(req.query.page)
  const page = Number(pageText)
  const fieldErrors = {}

  if (search.error) fieldErrors.q = search.error
  if (category.error) fieldErrors.category = category.error
  else if (category.value && !isItemCategory(category.value)) {
    fieldErrors.category = 'Choose a category from the list.'
  }
  if (location.error) fieldErrors.location_text = location.error
  if (reportType && !['lost', 'found'].includes(reportType)) {
    fieldErrors.report_type = 'Choose lost or found.'
  }
  if (!/^\d+$/.test(pageText) || !Number.isSafeInteger(page) || page < 1) {
    fieldErrors.page = 'Page must be a positive whole number.'
  }
  if (Object.keys(fieldErrors).length) {
    return res.status(400).json({
      message: 'Check the browse filters and try again.',
      fieldErrors,
    })
  }

  const from = (page - 1) * browsePageSize
  let query = supabase
    .from('items')
    .select(itemColumns, { count: 'exact' })
    .eq('status', 'active')
    .eq('review_status', 'approved')

  if (search.value) {
    const pattern = orFilterValue(search.value)
    query = query.or(`title.ilike."${pattern}",description.ilike."${pattern}"`)
  }
  if (reportType) query = query.eq('report_type', reportType)
  if (category.value) query = query.ilike('category', likePattern(category.value))
  if (location.value) query = query.ilike('location_text', likePattern(location.value))

  const { data: items, error, count } = await query
    .order('created_at', { ascending: false })
    .order('item_id', { ascending: false })
    .range(from, from + browsePageSize - 1)

  if (error) {
    console.error('Browsing item reports failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load items. Please try again.' })
  }

  const itemIds = items.map((item) => item.item_id)
  const [approvedClaims, viewerClaims] = await Promise.all([
    approvedClaimItemIds(itemIds),
    viewerClaimItemIds(itemIds, req.user?.user_id),
  ])
  if (approvedClaims.error || viewerClaims.error) {
    console.error(
      'Loading claim states failed:',
      approvedClaims.error?.code || viewerClaims.error?.code || 'unknown',
    )
    return res.status(500).json({ message: 'Could not load items. Please try again.' })
  }

  const results = items.map((item) => publicItem(item, {
    pendingHandover: approvedClaims.ids.has(String(item.item_id)),
    viewerId: req.user?.user_id ?? null,
    viewerHasClaim: viewerClaims.ids.has(String(item.item_id)),
    viewerCanClaim: req.user?.role === 'user',
  }))
  if (results.some((item) => !item)) {
    return res.status(503).json({ message: 'Photo display is not configured on the server.' })
  }

  const total = count || 0
  return res.json({
    items: results,
    pagination: {
      page,
      page_size: browsePageSize,
      total,
      total_pages: Math.ceil(total / browsePageSize),
    },
  })
})

router.post('/', requireAuth, parsePhoto, async (req, res) => {
  const { values, errors } = validateFields(req.body)
  const photoError = validatePhoto(req.file)
  if (photoError) errors.photo = photoError
  if (Object.keys(errors).length) return res.status(400).json({ errors })

  let uploadedImage
  if (req.file) {
    if (!cloudinaryReady()) {
      return res.status(503).json({ message: 'Photo uploads are not configured on the server.' })
    }
    try {
      uploadedImage = await uploadImage(req.file.buffer)
    } catch (error) {
      console.error('Cloudinary item image upload failed:', error?.http_code || error?.name || 'unknown')
      return res.status(502).json({ message: 'Could not upload the photo. Please try again.' })
    }
  }

  const { data: item, error } = await supabase
    .from('items')
    .insert({
      ...values,
      reporter_id: req.user.user_id,
      status: 'active',
      review_status: 'pending',
      image_name: uploadedImage?.public_id || null,
    })
    .select(itemColumns)
    .single()

  if (error) {
    if (uploadedImage?.public_id) {
      try {
        await removeImage(uploadedImage.public_id)
      } catch {
        console.error('Cloudinary cleanup failed after item creation failed.')
      }
    }
    console.error('Item creation failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not save your report. Please try again.' })
  }

  const result = withPhotoUrl(item)
  if (!result) {
    return res.status(503).json({ message: 'Photo display is not configured on the server.' })
  }
  return res.status(201).json({ item: result })
})

router.get('/mine', requireAuth, async (req, res) => {
  const { data: items, error } = await supabase
    .from('items')
    .select(itemColumns)
    .eq('reporter_id', req.user.user_id)
    .order('item_date', { ascending: false })

  if (error) {
    console.error('Loading own item reports failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load your reports.' })
  }

  const openClaims = await openClaimItemIds(items.map((item) => item.item_id))
  if (openClaims.error) {
    console.error('Loading report claim states failed:', openClaims.error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load your reports.' })
  }

  const results = items.map((item) => {
    const result = withPhotoUrl(item)
    return result ? {
      ...result,
      has_open_claim: openClaims.ids.has(String(item.item_id)),
    } : null
  })
  if (results.some((item) => !item)) {
    return res.status(503).json({ message: 'Photo display is not configured on the server.' })
  }
  return res.json({ items: results })
})

router.get('/mine/:id', requireAuth, async (req, res) => {
  const { data: item, error } = await findItem(req.params.id)
  if (error) {
    console.error('Loading item report failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load this report.' })
  }
  if (!item || !userCanManage(req.user, item)) {
    return res.status(404).json({ message: 'Report not found.' })
  }

  const openClaims = await openClaimItemIds([item.item_id])
  if (openClaims.error) {
    console.error('Loading report claim state failed:', openClaims.error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load this report.' })
  }
  const photoItem = withPhotoUrl(item)
  const result = photoItem ? {
    ...photoItem,
    has_open_claim: openClaims.ids.has(String(item.item_id)),
  } : null
  if (!result) {
    return res.status(503).json({ message: 'Photo display is not configured on the server.' })
  }
  return res.json({ item: result })
})

router.get('/:id', optionalAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(404).json({ message: 'Item not found.' })
  }

  const { data: item, error } = await supabase
    .from('items')
    .select(itemColumns)
    .eq('item_id', req.params.id)
    .eq('status', 'active')
    .eq('review_status', 'approved')
    .maybeSingle()

  if (error) {
    console.error('Loading public item detail failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load this item. Please try again.' })
  }
  if (!item) return res.status(404).json({ message: 'Item not found.' })

  const [approvedClaims, viewerClaims] = await Promise.all([
    approvedClaimItemIds([item.item_id]),
    viewerClaimItemIds([item.item_id], req.user?.user_id),
  ])
  if (approvedClaims.error || viewerClaims.error) {
    console.error(
      'Loading item claim state failed:',
      approvedClaims.error?.code || viewerClaims.error?.code || 'unknown',
    )
    return res.status(500).json({ message: 'Could not load this item. Please try again.' })
  }

  const result = publicItem(item, {
    pendingHandover: approvedClaims.ids.has(String(item.item_id)),
    viewerId: req.user?.user_id ?? null,
    viewerHasClaim: viewerClaims.ids.has(String(item.item_id)),
    viewerCanClaim: req.user?.role === 'user',
  })
  if (!result) {
    return res.status(503).json({ message: 'Photo display is not configured on the server.' })
  }
  return res.json({ item: result })
})

router.post('/:id/claims', requireAuth, async (req, res) => {
  if (!/^\d+$/.test(req.params.id) || !Number.isSafeInteger(Number(req.params.id))) {
    return res.status(404).json({ message: 'Item not found.' })
  }
  if (req.user.role !== 'user') {
    return res.status(403).json({ message: 'Only campus users can submit claims.' })
  }

  const errors = {}
  for (const field of Object.keys(req.body || {})) {
    if (field !== 'proof_description') errors[field] = 'This field is not accepted.'
  }
  const proof = typeof req.body?.proof_description === 'string'
    ? req.body.proof_description.trim()
    : ''
  if (!proof) errors.proof_description = 'Describe private details that prove this item is yours.'
  else if (proof.length > 1000) errors.proof_description = 'Use 1000 characters or fewer.'
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Check your ownership proof and try again.', errors })
  }

  const { data, error } = await supabase
    .from('claims')
    .insert({
      item_id: Number(req.params.id),
      claimant_id: req.user.user_id,
      proof_description: proof,
    })
    .select('claim_id, item_id, proof_description, status, review_note, created_at, reviewed_at')
    .single()

  if (error) {
    const conflict = error.code === '23505' || (
      error.code === 'P0001' && /own report|approved|active found|pending handover/i.test(error.message || '')
    )
    if (conflict) {
      return res.status(409).json({
        message: error.code === '23505'
          ? 'You already have an open claim for this item.'
          : error.message,
      })
    }
    if (error.code === '23503') return res.status(404).json({ message: 'Item not found.' })
    console.error('Submitting item claim failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not submit your claim. Please try again.' })
  }

  return res.status(201).json({ claim: data })
})

router.patch('/:id', requireAuth, parsePhoto, async (req, res) => {
  const { data: existingItem, error: findError } = await findItem(req.params.id)
  if (findError) {
    console.error('Loading item for update failed:', findError.code || 'unknown')
    return res.status(500).json({ message: 'Could not update this report.' })
  }
  if (!existingItem || !userCanManage(req.user, existingItem)) {
    return res.status(404).json({ message: 'Report not found.' })
  }
  if (existingItem.status === 'returned') {
    return res.status(409).json({ message: 'Returned reports cannot be changed.' })
  }

  const openClaims = await openClaimItemIds([existingItem.item_id])
  if (openClaims.error) {
    console.error('Checking report claims before update failed:', openClaims.error.code || 'unknown')
    return res.status(500).json({ message: 'Could not update this report.' })
  }
  if (openClaims.ids.has(String(existingItem.item_id))) {
    return res.status(409).json({
      message: 'This report cannot be edited while it has a pending or approved claim.',
      code: 'ITEM_HAS_OPEN_CLAIM',
    })
  }

  const { values, errors } = validateFields(req.body, {
    partial: true,
    allowStatus: true,
    existingCategory: existingItem.category,
  })
  if (Object.prototype.hasOwnProperty.call(req.body, 'status')) {
    if (req.body.status !== 'active' && req.body.status !== 'archived') {
      errors.status = 'Choose active or archived.'
    } else {
      values.status = req.body.status
    }
  }
  const photoError = validatePhoto(req.file)
  if (photoError) errors.photo = photoError
  if (Object.keys(errors).length) return res.status(400).json({ errors })
  if (!Object.keys(values).length && !req.file) {
    return res.status(400).json({ message: 'Make a change before saving.' })
  }

  let uploadedImage
  if (req.file) {
    if (!cloudinaryReady()) {
      return res.status(503).json({ message: 'Photo uploads are not configured on the server.' })
    }
    try {
      uploadedImage = await uploadImage(req.file.buffer)
    } catch (error) {
      console.error('Cloudinary item image update failed:', error?.http_code || error?.name || 'unknown')
      return res.status(502).json({ message: 'Could not upload the photo. Please try again.' })
    }
  }

  const updates = { ...values }
  if (uploadedImage) updates.image_name = uploadedImage.public_id
  const contentChanged = Object.keys(values).some((field) => field !== 'status') || Boolean(uploadedImage)
  if (contentChanged && existingItem.review_status !== 'pending') {
    updates.review_status = 'pending'
    updates.reviewed_by = null
    updates.reviewed_at = null
    updates.review_note = null
  }
  let updateQuery = supabase
    .from('items')
    .update(updates)
    .eq('item_id', req.params.id)
    .neq('status', 'returned')
  if (req.user.role !== 'admin') {
    updateQuery = updateQuery.eq('reporter_id', req.user.user_id)
  }
  const { data: item, error: updateError } = await updateQuery
    .select(itemColumns)
    .maybeSingle()

  if (updateError) {
    if (uploadedImage?.public_id) {
      try {
        await removeImage(uploadedImage.public_id)
      } catch {
        console.error('Cloudinary cleanup failed after item update failed.')
      }
    }
    console.error('Item update failed:', updateError.code || 'unknown')
    return res.status(500).json({ message: 'Could not update this report. Please try again.' })
  }
  if (!item) {
    if (uploadedImage?.public_id) {
      try {
        await removeImage(uploadedImage.public_id)
      } catch {
        console.error('Cloudinary cleanup failed after item update was rejected.')
      }
    }
    return res.status(409).json({ message: 'This report can no longer be changed.' })
  }

  if (uploadedImage && existingItem.image_name) {
    try {
      await removeImage(existingItem.image_name)
    } catch {
      console.error('Cloudinary cleanup failed after item photo replacement.')
    }
  }

  const result = withPhotoUrl(item)
  if (!result) {
    return res.status(503).json({ message: 'Photo display is not configured on the server.' })
  }
  return res.json({ item: result })
})

export default router
