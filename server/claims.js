import { Router } from 'express'
import { v2 as cloudinary } from 'cloudinary'
import { requireAuth } from './auth.js'
import { supabase } from './supabase.js'

const router = Router()
const mineColumns = `
  claim_id, item_id, proof_description, status, review_note, created_at, reviewed_at,
  item:items!claims_item_id_fkey(item_id, title, category, location_text, item_date, status, image_name)
`

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
})

function relatedRecord(value) {
  return Array.isArray(value) ? value[0] : value
}

function ownClaim(claim) {
  const item = relatedRecord(claim.item) || {}
  return {
    claim_id: claim.claim_id,
    item_id: claim.item_id,
    proof_description: claim.proof_description,
    status: claim.status,
    review_note: claim.review_note,
    created_at: claim.created_at,
    reviewed_at: claim.reviewed_at,
    item: {
      item_id: item.item_id,
      title: item.title,
      category: item.category,
      location_text: item.location_text,
      item_date: item.item_date,
      status: item.status,
      photo_url: item.image_name ? cloudinary.url(item.image_name, { secure: true }) : null,
    },
  }
}

router.get('/mine', requireAuth, async (req, res) => {
  const { data, error } = await supabase
    .from('claims')
    .select(mineColumns)
    .eq('claimant_id', req.user.user_id)
    .order('created_at', { ascending: false })
  if (error) {
    console.error('Loading own claims failed:', error.code || 'unknown')
    return res.status(500).json({ message: 'Could not load your claims. Please try again.' })
  }
  return res.json({ claims: (data || []).map(ownClaim) })
})

export default router
