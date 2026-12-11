/**
 * DEMO DATA ONLY.
 *
 * This script creates obviously fake local/demo accounts and item reports.
 * It refuses to run without the explicit --confirm-demo-data flag. Never run
 * it against a production Supabase project.
 */
import bcrypt from 'bcrypt'
import dotenv from 'dotenv'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))

dotenv.config({
  path: resolve(scriptDirectory, '..', '.env'),
  override: true,
  quiet: true,
})

if (!process.argv.includes('--confirm-demo-data')) {
  console.error(
    'Refusing to seed. This creates DEMO DATA in the configured Supabase project. ' +
    'Run `npm run seed:demo -- --confirm-demo-data` only against a development project.',
  )
  process.exit(1)
}

const { supabase } = await import('../supabase.js')
const demoPassword = 'DemoOnly!123'
const passwordHash = await bcrypt.hash(demoPassword, 12)

const demoUsers = [
  {
    key: 'admin',
    full_name: 'DEMO Administrator',
    email: 'demo.admin@example.invalid',
    role: 'admin',
  },
  {
    key: 'reporter',
    full_name: 'DEMO Report Owner',
    email: 'demo.reporter@example.invalid',
    role: 'user',
  },
  {
    key: 'claimant',
    full_name: 'DEMO Claimant',
    email: 'demo.claimant@example.invalid',
    role: 'user',
  },
]

function fail(operation, error) {
  const detail = error?.message || error?.code || 'unknown database error'
  throw new Error(`${operation} failed: ${detail}`)
}

async function assertExpectedSchema() {
  const [usersCheck, itemsCheck] = await Promise.all([
    supabase
      .from('users')
      .select('user_id, email_verified, session_version, deleted_at')
      .limit(1),
    supabase
      .from('items')
      .select('item_id, review_status, reviewed_by, reviewed_at, review_note')
      .limit(1),
  ])

  if (usersCheck.error || itemsCheck.error) {
    fail(
      'Schema check. Restore database/schema.sql and apply the documented migrations first',
      usersCheck.error || itemsCheck.error,
    )
  }
}

async function ensureDemoUser(specification) {
  const existing = await supabase
    .from('users')
    .select('user_id, session_version')
    .eq('email', specification.email)
    .limit(1)
    .maybeSingle()
  if (existing.error) fail(`Looking up ${specification.email}`, existing.error)

  const values = {
    full_name: specification.full_name,
    email: specification.email,
    password_hash: passwordHash,
    role: specification.role,
    email_verified: true,
    deleted_at: null,
  }

  if (existing.data) {
    values.session_version = Number(existing.data.session_version || 0) + 1
    const updated = await supabase
      .from('users')
      .update(values)
      .eq('user_id', existing.data.user_id)
      .select('user_id')
      .single()
    if (updated.error) fail(`Updating ${specification.email}`, updated.error)
    return updated.data.user_id
  }

  const inserted = await supabase
    .from('users')
    .insert({ ...values, session_version: 0 })
    .select('user_id')
    .single()
  if (inserted.error) fail(`Creating ${specification.email}`, inserted.error)
  return inserted.data.user_id
}

function dateDaysAgo(days) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

async function ensureDemoItem(specification, users) {
  const reporterId = users[specification.reporter]
  const isPending = specification.review_status === 'pending'
  const values = {
    reporter_id: reporterId,
    title: specification.title,
    description: specification.description,
    category: specification.category,
    location_text: specification.location_text,
    item_date: dateDaysAgo(specification.days_ago),
    report_type: specification.report_type,
    status: 'active',
    image_name: null,
    review_status: specification.review_status,
    reviewed_by: isPending ? null : users.admin,
    reviewed_at: isPending ? null : new Date().toISOString(),
    review_note: specification.review_note || null,
  }

  const existing = await supabase
    .from('items')
    .select('item_id')
    .eq('reporter_id', reporterId)
    .eq('title', specification.title)
    .limit(1)
    .maybeSingle()
  if (existing.error) fail(`Looking up ${specification.title}`, existing.error)

  if (existing.data) {
    const updated = await supabase
      .from('items')
      .update(values)
      .eq('item_id', existing.data.item_id)
    if (updated.error) fail(`Updating ${specification.title}`, updated.error)
    return
  }

  const inserted = await supabase.from('items').insert(values)
  if (inserted.error) fail(`Creating ${specification.title}`, inserted.error)
}

const demoItems = [
  {
    reporter: 'reporter',
    title: '[DEMO DATA] Blue Water Tumbler',
    description: 'DEMO DATA ONLY: A fake blue tumbler report for presentations and local testing.',
    category: 'Water Bottle / Tumbler',
    location_text: 'DEMO Library Entrance',
    days_ago: 1,
    report_type: 'found',
    review_status: 'approved',
  },
  {
    reporter: 'claimant',
    title: '[DEMO DATA] Student ID Holder',
    description: 'DEMO DATA ONLY: A fictional missing ID holder with no real personal information.',
    category: 'IDs & Cards',
    location_text: 'DEMO Main Hall',
    days_ago: 2,
    report_type: 'lost',
    review_status: 'approved',
  },
  {
    reporter: 'reporter',
    title: '[DEMO DATA] Black Backpack Pending Review',
    description: 'DEMO DATA ONLY: A fake backpack waiting in the administrator review queue.',
    category: 'Bags & Backpacks',
    location_text: 'DEMO Covered Court',
    days_ago: 0,
    report_type: 'found',
    review_status: 'pending',
  },
  {
    reporter: 'claimant',
    title: '[DEMO DATA] Rejected Umbrella Report',
    description: 'DEMO DATA ONLY: A fictional report included to demonstrate the rejected state.',
    category: 'Umbrella',
    location_text: 'DEMO Building A',
    days_ago: 3,
    report_type: 'lost',
    review_status: 'rejected',
    review_note: 'DEMO DATA: rejected so the interface can demonstrate this status.',
  },
]

try {
  await assertExpectedSchema()

  const users = {}
  for (const specification of demoUsers) {
    users[specification.key] = await ensureDemoUser(specification)
  }
  for (const specification of demoItems) {
    await ensureDemoItem(specification, users)
  }

  console.log('DEMO DATA seed complete.')
  console.log('All demo accounts use the password: DemoOnly!123')
  console.log('Demo emails use the reserved example.invalid domain and cannot receive mail.')
} catch (error) {
  console.error(error instanceof Error ? error.message : 'The demo seed failed.')
  process.exitCode = 1
}
