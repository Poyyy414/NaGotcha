import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ITEM_CATEGORIES } from '../../shared/itemCategories.mjs'
import { adminApi } from './adminApi.js'
import { useAuth } from './useAuth.js'

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-PH', {
    day: 'numeric', month: 'short', year: 'numeric',
  }).format(date)
}

function ReviewBadge({ status }) {
  const [label, color] = {
    pending: ['Pending review', 'bg-amber-100 text-amber-900'],
    approved: ['Approved', 'bg-emerald-100 text-emerald-900'],
    rejected: ['Rejected', 'bg-red-100 text-red-800'],
  }[status] || ['Unknown', 'bg-ink/10 text-ink']
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold uppercase ${color}`}>{label}</span>
}

function ReportPhoto({ item, className = '' }) {
  if (item?.photo_url) {
    return <img alt={`Photo of ${item.title}`} className={`bg-light object-cover ${className}`} src={item.photo_url} />
  }
  return (
    <div className={`grid place-items-center bg-light px-5 text-center text-sm font-semibold text-primary ${className}`} role="img" aria-label={`No photo available for ${item?.title || 'this report'}`}>
      No photo available
    </div>
  )
}

function AdminShell({ children }) {
  const { user, logout } = useAuth()
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  async function handleLogout() {
    setLoggingOut(true)
    setLogoutError('')
    try {
      await logout()
    } catch (error) {
      setLogoutError(error.message || 'Unable to log out.')
      setLoggingOut(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#f4f7f4] text-ink lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="bg-deep px-5 py-5 text-white lg:flex lg:min-h-screen lg:flex-col lg:px-6 lg:py-7">
        <Link className="inline-flex items-center gap-2 rounded-sm text-xl font-extrabold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold" to="/admin/items">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-gold text-deep">⌕</span>
          NaGotcha!
        </Link>
        <p className="mt-1 pl-11 text-[0.65rem] font-bold uppercase tracking-[0.2em] text-gold">Admin portal</p>
        <nav aria-label="Administrator navigation" className="mt-6 flex flex-wrap gap-2 lg:flex-col">
          <Link className="rounded-lg bg-white/10 px-4 py-3 text-sm font-semibold text-white" to="/admin/items">Item reports</Link>
          <Link className="rounded-lg px-4 py-3 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white" to="/browse">Browse items</Link>
        </nav>
        <div className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4 lg:mt-auto">
          <p className="text-xs font-bold uppercase tracking-wide text-gold">Administrator access</p>
          <p className="mt-2 break-words text-sm font-semibold">{user.full_name || user.email}</p>
          <p className="mt-1 text-xs text-white/65">Review submitted campus reports.</p>
        </div>
        {logoutError && <p className="mt-3 text-sm text-red-200" role="alert">{logoutError}</p>}
        <button className="mt-3 min-h-11 rounded-lg border border-white/20 px-4 text-left text-sm font-semibold hover:bg-white/10 disabled:opacity-60" disabled={loggingOut} onClick={handleLogout} type="button">
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      </aside>
      <div className="min-w-0 px-4 py-6 sm:px-7 lg:px-9 lg:py-8">{children}</div>
    </main>
  )
}

function LoadingRows() {
  return (
    <div className="space-y-3" role="status" aria-label="Loading item reports">
      {Array.from({ length: 5 }, (_, index) => <div className="h-16 animate-pulse rounded-lg bg-primary/10" key={index} />)}
    </div>
  )
}

function AdminItemsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.toString()
  const [items, setItems] = useState([])
  const [stats, setStats] = useState({ pending_reports: 0 })
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 0 })
  const [selectedId, setSelectedId] = useState(null)
  const [selectedItem, setSelectedItem] = useState(null)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [pageError, setPageError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [reviewing, setReviewing] = useState('')
  const [notice, setNotice] = useState(null)
  const [retryKey, setRetryKey] = useState(0)
  const requestRef = useRef(0)
  const reviewStatus = searchParams.get('review_status') || 'pending'
  const category = searchParams.get('category') || ''

  useEffect(() => {
    const controller = new AbortController()
    const requestId = ++requestRef.current
    // This effect owns the list request lifecycle.
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    setPageError('')
    const params = Object.fromEntries(new URLSearchParams(query))
    if (!params.review_status) params.review_status = 'pending'

    adminApi.listItems(params, controller.signal)
      .then((payload) => {
        if (requestId !== requestRef.current) return
        setItems(payload.items)
        setStats(payload.stats)
        setPagination(payload.pagination)
        setSelectedId((current) => {
          if (current && payload.items.some((item) => String(item.item_id) === String(current))) return current
          return payload.items[0]?.item_id || null
        })
      })
      .catch((error) => {
        if (error.name !== 'AbortError' && requestId === requestRef.current) {
          setPageError(error.message || 'Could not load item reports.')
        }
      })
      .finally(() => {
        if (requestId === requestRef.current) setLoading(false)
      })
    return () => controller.abort()
  }, [query, retryKey])

  useEffect(() => {
    if (!selectedId) {
      // Clearing the external selection also clears its loaded detail record.
      // oxlint-disable-next-line react/set-state-in-effect
      setSelectedItem(null)
      return undefined
    }
    const controller = new AbortController()
    // This effect owns the detail request lifecycle.
    // oxlint-disable-next-line react/set-state-in-effect
    setDetailLoading(true)
    setDetailError('')
    setReason('')
    setReasonError('')
    adminApi.getItem(selectedId, controller.signal)
      .then(({ item }) => setSelectedItem(item))
      .catch((error) => {
        if (error.name !== 'AbortError') setDetailError(error.message || 'Could not load this report.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false)
      })
    return () => controller.abort()
  }, [selectedId])

  function setFilter(name, value) {
    const next = new URLSearchParams(query)
    if (value && !(name === 'review_status' && value === 'pending')) next.set(name, value)
    else next.delete(name)
    next.delete('page')
    setSearchParams(next)
    setNotice(null)
  }

  function goToPage(page) {
    const next = new URLSearchParams(query)
    if (page > 1) next.set('page', String(page))
    else next.delete('page')
    setSearchParams(next)
  }

  async function review(decision) {
    if (!selectedItem) return
    const cleanReason = reason.trim()
    if (decision === 'rejected' && !cleanReason) {
      setReasonError('Enter a reason before rejecting this report.')
      return
    }
    const verb = decision === 'approved' ? 'approve' : 'reject'
    if (!window.confirm(`${verb[0].toUpperCase()}${verb.slice(1)} “${selectedItem.title}”?`)) return

    setReviewing(decision)
    setReasonError('')
    setNotice(null)
    try {
      await adminApi.reviewItem(selectedItem.item_id, decision, cleanReason)
      setNotice({ type: 'success', text: `Report ${decision === 'approved' ? 'approved' : 'rejected'} successfully.` })
      setSelectedId(null)
      setSelectedItem(null)
      setRetryKey((value) => value + 1)
    } catch (error) {
      if (error.status === 409 || error.code === 'ALREADY_REVIEWED') {
        setNotice({ type: 'error', text: error.message })
        setSelectedId(null)
        setSelectedItem(null)
        setRetryKey((value) => value + 1)
      } else {
        setReasonError(error.fieldErrors?.reason || '')
        setNotice({ type: 'error', text: error.message || 'Could not save this review.' })
      }
    } finally {
      setReviewing('')
    }
  }

  return (
    <AdminShell>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Administration</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-deep">Item report review</h1>
          <p className="mt-2 text-sm text-ink/65">Approve appropriate reports before they appear in Browse.</p>
        </div>
        <Link className="text-sm font-semibold text-primary underline underline-offset-4" to="/browse">Open public Browse</Link>
      </header>

      <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:max-w-2xl">
        <div className="rounded-xl border border-ink/10 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-ink/55">Pending reports</p>
          <p className="mt-2 text-3xl font-extrabold text-deep">{stats.pending_reports}</p>
        </div>
        <div className="rounded-xl border border-ink/10 bg-white p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wide text-ink/55">Current results</p>
          <p className="mt-2 text-3xl font-extrabold text-deep">{pagination.total}</p>
        </div>
      </section>

      {notice && (
        <p className={`mt-5 rounded-lg border px-4 py-3 text-sm ${notice.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`} role={notice.type === 'error' ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}

      <section className="mt-6 rounded-xl border border-ink/10 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
          <label className="text-sm font-semibold text-ink">
            Review status
            <select className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 bg-white px-3" onChange={(event) => setFilter('review_status', event.target.value)} value={reviewStatus}>
              <option value="pending">Pending review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="all">All reports</option>
            </select>
          </label>
          <label className="text-sm font-semibold text-ink">
            Category
            <select className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 bg-white px-3" onChange={(event) => setFilter('category', event.target.value)} value={category}>
              <option value="">All categories</option>
              {ITEM_CATEGORIES.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
            </select>
          </label>
        </div>
      </section>

      {pageError ? (
        <section className="mt-6 rounded-xl border border-red-200 bg-white p-8 text-center" role="alert">
          <h2 className="text-xl font-bold text-deep">Reports could not be loaded</h2>
          <p className="mt-2 text-sm text-red-800">{pageError}</p>
          <button className="mt-5 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white" onClick={() => setRetryKey((value) => value + 1)} type="button">Try again</button>
        </section>
      ) : loading ? (
        <div className="mt-6"><LoadingRows /></div>
      ) : items.length === 0 ? (
        <section className="mt-6 rounded-xl bg-white p-10 text-center shadow-sm">
          <h2 className="text-xl font-bold text-deep">{reviewStatus === 'pending' ? 'No reports waiting for review' : 'No reports match these filters'}</h2>
          <p className="mt-2 text-sm text-ink/65">New submissions will appear here automatically.</p>
        </section>
      ) : (
        <div className="mt-6 grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
          <section className="min-w-0 rounded-xl border border-ink/10 bg-white shadow-sm">
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead className="bg-light text-xs uppercase tracking-wide text-ink/60">
                  <tr><th className="px-4 py-3">Item</th><th className="px-4 py-3">Reporter</th><th className="px-4 py-3">Submitted</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-ink/10">
                  {items.map((item) => (
                    <tr className={String(selectedId) === String(item.item_id) ? 'bg-light/70' : 'hover:bg-light/40'} key={item.item_id}>
                      <td className="px-4 py-4"><p className="font-bold text-deep">{item.title}</p><p className="mt-1 text-xs text-ink/60">{item.category} · {item.report_type}</p></td>
                      <td className="px-4 py-4"><p className="font-medium">{item.reporter.name}</p><p className="mt-1 text-xs text-ink/60">{item.reporter.email}</p></td>
                      <td className="px-4 py-4">{formatDate(item.created_at)}</td>
                      <td className="px-4 py-4"><ReviewBadge status={item.review_status} /></td>
                      <td className="px-4 py-4"><button className="font-bold text-primary underline underline-offset-4" onClick={() => setSelectedId(item.item_id)} type="button">Review</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-ink/10 lg:hidden">
              {items.map((item) => (
                <li className="p-4" key={item.item_id}>
                  <div className="flex items-start justify-between gap-3"><div><h2 className="font-bold text-deep">{item.title}</h2><p className="mt-1 text-sm text-ink/65">{item.reporter.name}</p></div><ReviewBadge status={item.review_status} /></div>
                  <p className="mt-3 text-sm text-ink/65">{item.category} · {formatDate(item.created_at)}</p>
                  <button className="mt-4 min-h-11 w-full rounded-lg border border-primary px-4 text-sm font-bold text-primary" onClick={() => setSelectedId(item.item_id)} type="button">View report</button>
                </li>
              ))}
            </ul>
            {pagination.total_pages > 1 && (
              <nav aria-label="Report pages" className="flex items-center justify-between border-t border-ink/10 p-4">
                <button className="min-h-10 rounded-lg border border-ink/20 px-4 text-sm font-semibold disabled:opacity-40" disabled={pagination.page <= 1} onClick={() => goToPage(pagination.page - 1)} type="button">Previous</button>
                <span className="text-sm font-semibold">Page {pagination.page} of {pagination.total_pages}</span>
                <button className="min-h-10 rounded-lg border border-ink/20 px-4 text-sm font-semibold disabled:opacity-40" disabled={pagination.page >= pagination.total_pages} onClick={() => goToPage(pagination.page + 1)} type="button">Next</button>
              </nav>
            )}
          </section>

          <aside className="min-w-0 rounded-xl border border-ink/10 bg-white p-5 shadow-sm xl:sticky xl:top-6 xl:h-fit" aria-live="polite">
            {detailLoading ? <LoadingRows /> : detailError ? (
              <p className="rounded-lg bg-red-50 p-4 text-sm text-red-800" role="alert">{detailError}</p>
            ) : !selectedItem ? (
              <p className="py-10 text-center text-sm text-ink/60">Select a report to review its details.</p>
            ) : (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2"><ReviewBadge status={selectedItem.review_status} /><span className="text-xs font-bold uppercase text-primary">{selectedItem.report_type}</span></div>
                <ReportPhoto className="mt-4 aspect-[4/3] w-full rounded-lg" item={selectedItem} />
                <h2 className="mt-5 break-words text-2xl font-bold text-deep">{selectedItem.title}</h2>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-ink/75">{selectedItem.description}</p>
                <dl className="mt-5 space-y-3 border-y border-ink/10 py-5 text-sm">
                  <div><dt className="font-bold text-ink/55">Reporter</dt><dd className="mt-1 break-words">{selectedItem.reporter.name} · {selectedItem.reporter.email}</dd></div>
                  <div><dt className="font-bold text-ink/55">Category</dt><dd className="mt-1">{selectedItem.category}</dd></div>
                  <div><dt className="font-bold text-ink/55">Location</dt><dd className="mt-1 break-words">{selectedItem.location_text}</dd></div>
                  <div><dt className="font-bold text-ink/55">Item date</dt><dd className="mt-1">{formatDate(selectedItem.item_date)}</dd></div>
                </dl>
                {selectedItem.review_status === 'rejected' && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800"><span className="font-bold">Rejection reason:</span> {selectedItem.review_note}</p>}
                {selectedItem.review_status === 'pending' && (
                  <div className="mt-5">
                    <label className="block text-sm font-bold text-ink" htmlFor="rejection-reason">Reason for rejection</label>
                    <textarea aria-describedby={reasonError ? 'rejection-reason-error' : 'rejection-reason-hint'} aria-invalid={Boolean(reasonError)} className={`mt-2 min-h-24 w-full resize-y rounded-lg border px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-primary/25 ${reasonError ? 'border-red-500' : 'border-ink/20'}`} id="rejection-reason" maxLength={300} onChange={(event) => { setReason(event.target.value); setReasonError('') }} placeholder="Required only when rejecting" value={reason} />
                    <p className="mt-1 text-xs text-ink/55" id="rejection-reason-hint">{reason.length}/300 characters</p>
                    {reasonError && <p className="mt-2 text-sm text-red-700" id="rejection-reason-error">{reasonError}</p>}
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <button className="min-h-12 rounded-lg bg-primary px-4 text-sm font-bold text-white disabled:opacity-60" disabled={Boolean(reviewing)} onClick={() => review('approved')} type="button">{reviewing === 'approved' ? 'Approving…' : 'Approve'}</button>
                      <button className="min-h-12 rounded-lg border border-red-300 px-4 text-sm font-bold text-red-700 disabled:opacity-60" disabled={Boolean(reviewing)} onClick={() => review('rejected')} type="button">{reviewing === 'rejected' ? 'Rejecting…' : 'Reject'}</button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </AdminShell>
  )
}

export { AdminItemsPage }
