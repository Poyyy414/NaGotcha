import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { adminApi } from './adminApi.js'
import {
  AdminShell,
  LoadingRows,
  ReportPhoto,
  ReviewBadge,
} from './AdminShared.jsx'
import { formatDate } from './adminUtils.js'
import { StatusBadge } from './StatusBadge.jsx'
import { useConfirmDialog } from './useConfirmDialog.jsx'

const emptyStats = {
  total_reports: 0,
  pending_reports: 0,
  pending_claims: 0,
  active_found_items: 0,
  returned_items: 0,
}

function ReturnedBadge() {
  return <StatusBadge status="returned" />
}

function AdminClaimsPage() {
  const { confirm, confirmationDialog } = useConfirmDialog()
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.toString()
  const status = searchParams.get('status') || 'pending'
  const [claims, setClaims] = useState([])
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 0 })
  const [stats, setStats] = useState(emptyStats)
  const [selectedId, setSelectedId] = useState(null)
  const [selectedClaim, setSelectedClaim] = useState(null)
  const [loading, setLoading] = useState(true)
  const [statsLoading, setStatsLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [pageError, setPageError] = useState('')
  const [statsError, setStatsError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [note, setNote] = useState('')
  const [noteError, setNoteError] = useState('')
  const [reviewing, setReviewing] = useState('')
  const [handoverConfirmed, setHandoverConfirmed] = useState(false)
  const [recordingHandover, setRecordingHandover] = useState(false)
  const [notice, setNotice] = useState(null)
  const [retryKey, setRetryKey] = useState(0)
  const requestRef = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    const requestId = ++requestRef.current
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    setPageError('')
    const params = Object.fromEntries(new URLSearchParams(query))
    if (!params.status) params.status = 'pending'
    adminApi.listClaims(params, controller.signal)
      .then((payload) => {
        if (requestId !== requestRef.current) return
        setClaims(payload.claims)
        setPagination(payload.pagination)
        setSelectedId((current) => {
          if (current && payload.claims.some((claim) => String(claim.claim_id) === String(current))) return current
          return payload.claims[0]?.claim_id || null
        })
      })
      .catch((error) => {
        if (error.name !== 'AbortError' && requestId === requestRef.current) {
          setPageError(error.message || 'Could not load claims.')
        }
      })
      .finally(() => {
        if (requestId === requestRef.current) setLoading(false)
      })
    return () => controller.abort()
  }, [query, retryKey])

  useEffect(() => {
    const controller = new AbortController()
    // oxlint-disable-next-line react/set-state-in-effect
    setStatsLoading(true)
    setStatsError('')
    adminApi.getStats(controller.signal)
      .then(({ stats: nextStats }) => setStats(nextStats))
      .catch((error) => {
        if (error.name !== 'AbortError') setStatsError(error.message || 'Could not load dashboard statistics.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setStatsLoading(false)
      })
    return () => controller.abort()
  }, [retryKey])

  useEffect(() => {
    if (!selectedId) {
      // oxlint-disable-next-line react/set-state-in-effect
      setSelectedClaim(null)
      return undefined
    }
    const controller = new AbortController()
    // oxlint-disable-next-line react/set-state-in-effect
    setDetailLoading(true)
    setDetailError('')
    setNote('')
    setNoteError('')
    setHandoverConfirmed(false)
    adminApi.getClaim(selectedId, controller.signal)
      .then(({ claim }) => setSelectedClaim(claim))
      .catch((error) => {
        if (error.name !== 'AbortError') setDetailError(error.message || 'Could not load this claim.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false)
      })
    return () => controller.abort()
  }, [selectedId])

  function refresh({ clearSelection = false } = {}) {
    if (clearSelection) {
      setSelectedId(null)
      setSelectedClaim(null)
    }
    setRetryKey((value) => value + 1)
  }

  function setStatusFilter(value) {
    const next = new URLSearchParams(query)
    if (value && value !== 'pending') next.set('status', value)
    else next.delete('status')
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

  async function reviewClaim(decision) {
    if (!selectedClaim) return
    const cleanNote = note.trim()
    if (decision === 'rejected' && !cleanNote) {
      setNoteError('Enter a reason before rejecting this claim.')
      return
    }
    const verb = decision === 'approved' ? 'Approve' : 'Reject'
    const accepted = await confirm({
      title: `${verb} this claim?`,
      message: decision === 'approved'
        ? `Approve the ownership claim for “${selectedClaim.item.title}”? Other pending claims for this item will be rejected.`
        : `Reject the ownership claim for “${selectedClaim.item.title}”? The claimant will see your reason.`,
      confirmLabel: decision === 'approved' ? 'Approve claim' : 'Reject claim',
      tone: decision === 'rejected' ? 'danger' : 'primary',
    })
    if (!accepted) return

    setReviewing(decision)
    setNoteError('')
    setNotice(null)
    try {
      await adminApi.reviewClaim(selectedClaim.claim_id, decision, cleanNote)
      setNotice({
        type: 'success',
        text: `Claim ${decision === 'approved' ? 'approved' : 'rejected'} successfully.`,
      })
      refresh({ clearSelection: true })
    } catch (error) {
      setNoteError(error.fieldErrors?.note || '')
      setNotice({ type: 'error', text: error.message || 'Could not save this decision.' })
      if (error.status === 409 || error.code === 'CLAIM_REVIEW_CONFLICT') {
        refresh({ clearSelection: true })
      }
    } finally {
      setReviewing('')
    }
  }

  async function completeHandover() {
    if (!selectedClaim || !handoverConfirmed) return
    const accepted = await confirm({
      title: 'Record completed handover?',
      message: `Confirm that “${selectedClaim.item.title}” was physically handed to the approved claimant offline. The item will be marked Returned.`,
      confirmLabel: 'Mark as returned',
    })
    if (!accepted) return
    setRecordingHandover(true)
    setNotice(null)
    try {
      const { item } = await adminApi.completeHandover(selectedClaim.item.item_id)
      setSelectedClaim((current) => current ? {
        ...current,
        item: { ...current.item, status: item.status, handover: item.handover },
      } : current)
      setNotice({ type: 'success', text: 'Physical handover recorded. The item is now returned.' })
      setHandoverConfirmed(false)
      refresh()
    } catch (error) {
      setNotice({ type: 'error', text: error.message || 'Could not record this handover.' })
      if (error.status === 409 || error.code === 'HANDOVER_CONFLICT') refresh({ clearSelection: true })
    } finally {
      setRecordingHandover(false)
    }
  }

  const statCards = [
    ['Total reports', stats.total_reports],
    ['Pending reports', stats.pending_reports],
    ['Pending claims', stats.pending_claims],
    ['Active found items', stats.active_found_items],
    ['Returned items', stats.returned_items],
  ]

  return (
    <AdminShell active="claims">
      {confirmationDialog}
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Administration</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-deep">Claim review and handover</h1>
        <p className="mt-2 text-sm text-ink/65">Compare private proof with the report, decide claims, and record completed offline handovers.</p>
      </header>

      <section aria-label="Dashboard statistics" className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {statCards.map(([label, value]) => (
          <div className="rounded-xl border border-ink/10 bg-white p-4 shadow-sm" key={label}>
            <p className="text-[0.68rem] font-bold uppercase tracking-wide text-ink/55">{label}</p>
            <p className="mt-2 text-2xl font-extrabold text-deep">{statsLoading ? '—' : value}</p>
          </div>
        ))}
      </section>
      {statsError && <p className="mt-3 text-sm text-red-700" role="alert">{statsError}</p>}

      {notice && (
        <p className={`mt-5 rounded-lg border px-4 py-3 text-sm ${notice.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`} role={notice.type === 'error' ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}

      <section className="mt-6 rounded-xl border border-ink/10 bg-white p-4 shadow-sm sm:p-5">
        <label className="block max-w-sm text-sm font-semibold text-ink">
          Claim status
          <select className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 bg-white px-3" onChange={(event) => setStatusFilter(event.target.value)} value={status}>
            <option value="pending">Pending review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="all">All claims</option>
          </select>
        </label>
      </section>

      {pageError ? (
        <section className="mt-6 rounded-xl border border-red-200 bg-white p-8 text-center" role="alert">
          <h2 className="text-xl font-bold text-deep">Claims could not be loaded</h2>
          <p className="mt-2 text-sm text-red-800">{pageError}</p>
          <button className="mt-5 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white" onClick={() => refresh()} type="button">Try again</button>
        </section>
      ) : loading ? (
        <div className="mt-6"><LoadingRows /></div>
      ) : claims.length === 0 ? (
        <section className="mt-6 rounded-xl bg-white p-10 text-center shadow-sm">
          <h2 className="text-xl font-bold text-deep">{status === 'pending' ? 'No claims waiting for review' : 'No claims match this filter'}</h2>
          <p className="mt-2 text-sm text-ink/65">New ownership claims will appear here.</p>
        </section>
      ) : (
        <div className="mt-6 grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <section className="min-w-0 rounded-xl border border-ink/10 bg-white shadow-sm">
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead className="bg-light text-xs uppercase tracking-wide text-ink/60">
                  <tr><th className="px-4 py-3">Claim</th><th className="px-4 py-3">Item</th><th className="px-4 py-3">Claimant</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-ink/10">
                  {claims.map((claim) => (
                    <tr className={String(selectedId) === String(claim.claim_id) ? 'bg-light/70' : 'hover:bg-light/40'} key={claim.claim_id}>
                      <td className="px-4 py-4 font-semibold">#{claim.claim_id}</td>
                      <td className="px-4 py-4"><p className="font-bold text-deep">{claim.item.title}</p><p className="mt-1 text-xs text-ink/60">{claim.item.category}</p></td>
                      <td className="px-4 py-4"><p className="font-medium">{claim.claimant.name}</p><p className="mt-1 text-xs text-ink/60">{claim.claimant.email}</p></td>
                      <td className="px-4 py-4">{formatDate(claim.created_at)}</td>
                      <td className="px-4 py-4"><ReviewBadge kind="claim" status={claim.status} /></td>
                      <td className="px-4 py-4"><button className="font-bold text-primary underline underline-offset-4" onClick={() => setSelectedId(claim.claim_id)} type="button">Review</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-ink/10 lg:hidden">
              {claims.map((claim) => (
                <li className="p-4" key={claim.claim_id}>
                  <div className="flex items-start justify-between gap-3"><div><h2 className="font-bold text-deep">{claim.item.title}</h2><p className="mt-1 text-sm text-ink/65">{claim.claimant.name}</p></div><ReviewBadge kind="claim" status={claim.status} /></div>
                  <p className="mt-3 text-sm text-ink/65">Claim #{claim.claim_id} · {formatDate(claim.created_at)}</p>
                  <button className="mt-4 min-h-11 w-full rounded-lg border border-primary px-4 text-sm font-bold text-primary" onClick={() => setSelectedId(claim.claim_id)} type="button">View claim</button>
                </li>
              ))}
            </ul>
            {pagination.total_pages > 1 && (
              <nav aria-label="Claim pages" className="flex items-center justify-between border-t border-ink/10 p-4">
                <button className="min-h-10 rounded-lg border border-ink/20 px-4 text-sm font-semibold disabled:opacity-40" disabled={pagination.page <= 1} onClick={() => goToPage(pagination.page - 1)} type="button">Previous</button>
                <span className="text-sm font-semibold">Page {pagination.page} of {pagination.total_pages}</span>
                <button className="min-h-10 rounded-lg border border-ink/20 px-4 text-sm font-semibold disabled:opacity-40" disabled={pagination.page >= pagination.total_pages} onClick={() => goToPage(pagination.page + 1)} type="button">Next</button>
              </nav>
            )}
          </section>

          <aside aria-live="polite" className="min-w-0 rounded-xl border border-ink/10 bg-white p-5 shadow-sm xl:sticky xl:top-6 xl:h-fit">
            {detailLoading ? <LoadingRows /> : detailError ? (
              <p className="rounded-lg bg-red-50 p-4 text-sm text-red-800" role="alert">{detailError}</p>
            ) : !selectedClaim ? (
              <p className="py-10 text-center text-sm text-ink/60">Select a claim to review its private proof.</p>
            ) : (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2"><ReviewBadge kind="claim" status={selectedClaim.status} />{selectedClaim.item.status === 'returned' && <ReturnedBadge />}</div>
                <ReportPhoto className="mt-4 aspect-[4/3] w-full rounded-lg" item={{ ...selectedClaim.item, photo_url: selectedClaim.item.photo_url }} />
                <h2 className="mt-5 break-words text-2xl font-bold text-deep">{selectedClaim.item.title}</h2>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-ink/75">{selectedClaim.item.description}</p>
                <dl className="mt-5 space-y-3 border-y border-ink/10 py-5 text-sm">
                  <div><dt className="font-bold text-ink/55">Claimant</dt><dd className="mt-1 break-words">{selectedClaim.claimant.name} · {selectedClaim.claimant.email}</dd></div>
                  <div><dt className="font-bold text-ink/55">Category</dt><dd className="mt-1">{selectedClaim.item.category}</dd></div>
                  <div><dt className="font-bold text-ink/55">Location</dt><dd className="mt-1 break-words">{selectedClaim.item.location_text}</dd></div>
                  <div><dt className="font-bold text-ink/55">Item date</dt><dd className="mt-1">{formatDate(selectedClaim.item.item_date)}</dd></div>
                </dl>

                <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-label="Private ownership proof">
                  <p className="text-xs font-bold uppercase tracking-wide text-amber-900">Private ownership proof</p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-ink">{selectedClaim.proof_description}</p>
                </section>

                {selectedClaim.review_note && (
                  <p className="mt-4 rounded-lg bg-light p-3 text-sm text-ink"><span className="font-bold">Admin note:</span> {selectedClaim.review_note}</p>
                )}
                {selectedClaim.reviewed_at && (
                  <p className="mt-2 text-xs text-ink/60">Decided by {selectedClaim.reviewer_label || 'Administrator'} on {formatDate(selectedClaim.reviewed_at)}.</p>
                )}

                {selectedClaim.status === 'pending' && (
                  <div className="mt-5">
                    <label className="block text-sm font-bold text-ink" htmlFor="claim-review-note">Review note</label>
                    <textarea aria-describedby={noteError ? 'claim-review-note-error' : 'claim-review-note-hint'} aria-invalid={Boolean(noteError)} className={`mt-2 min-h-24 w-full resize-y rounded-lg border px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-primary/25 ${noteError ? 'border-red-500' : 'border-ink/20'}`} id="claim-review-note" maxLength={300} onChange={(event) => { setNote(event.target.value); setNoteError('') }} placeholder="Optional when approving; required when rejecting" value={note} />
                    <p className="mt-1 text-xs text-ink/55" id="claim-review-note-hint">{note.length}/300 characters</p>
                    {noteError && <p className="mt-2 text-sm text-red-700" id="claim-review-note-error">{noteError}</p>}
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <button className="min-h-12 rounded-lg bg-primary px-4 text-sm font-bold text-white disabled:opacity-60" disabled={Boolean(reviewing)} onClick={() => reviewClaim('approved')} type="button">{reviewing === 'approved' ? 'Approving…' : 'Approve'}</button>
                      <button className="min-h-12 rounded-lg border border-red-300 px-4 text-sm font-bold text-red-700 disabled:opacity-60" disabled={Boolean(reviewing)} onClick={() => reviewClaim('rejected')} type="button">{reviewing === 'rejected' ? 'Rejecting…' : 'Reject'}</button>
                    </div>
                  </div>
                )}

                {selectedClaim.status === 'approved' && selectedClaim.item.status === 'active' && (
                  <section className="mt-6 rounded-xl border border-primary/20 bg-light p-4">
                    <h3 className="font-bold text-deep">Record physical handover</h3>
                    <p className="mt-2 text-sm leading-6 text-ink/70">Only continue after the item was handed to the approved claimant offline.</p>
                    <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm font-semibold text-ink">
                      <input checked={handoverConfirmed} className="mt-0.5 h-5 w-5 accent-primary" onChange={(event) => setHandoverConfirmed(event.target.checked)} type="checkbox" />
                      I confirm the physical handover happened offline.
                    </label>
                    <button className="mt-4 min-h-12 w-full rounded-lg bg-primary px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50" disabled={!handoverConfirmed || recordingHandover} onClick={completeHandover} type="button">{recordingHandover ? 'Recording…' : 'Mark item as returned'}</button>
                  </section>
                )}

                {selectedClaim.item.status === 'returned' && selectedClaim.item.handover && (
                  <p className="mt-5 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
                    <span className="font-bold">Handover recorded:</span> {selectedClaim.item.handover.recorded_by} on {formatDate(selectedClaim.item.handover.recorded_at)}.
                  </p>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </AdminShell>
  )
}

export { AdminClaimsPage }
