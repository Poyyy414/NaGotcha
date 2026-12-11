import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { adminApi } from './adminApi.js'
import { AdminShell, LoadingRows } from './AdminShared.jsx'
import { formatDate } from './adminUtils.js'
import { useAuth } from './useAuth.js'
import { useConfirmDialog } from './useConfirmDialog.jsx'

const blankAccount = { full_name: '', email: '', password: '', role: 'user' }

function RoleBadge({ role }) {
  const classes = role === 'admin'
    ? 'bg-violet-100 text-violet-900'
    : 'bg-sky-100 text-sky-900'
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold uppercase ${classes}`}>{role === 'admin' ? 'Administrator' : 'User'}</span>
}

function StatusBadge({ deleted }) {
  return deleted
    ? <span className="rounded-full bg-ink/10 px-2.5 py-1 text-xs font-bold uppercase text-ink/75">Deleted</span>
    : <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold uppercase text-emerald-900">Active</span>
}

function FieldError({ children, id }) {
  return children ? <p className="mt-1 text-sm text-red-700" id={id}>{children}</p> : null
}

function AdminUsersPage() {
  const { user: signedInAdmin } = useAuth()
  const { confirm, confirmationDialog } = useConfirmDialog()
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.toString()
  const urlSearch = searchParams.get('q') || ''
  const roleFilter = searchParams.get('role') || 'all'
  const statusFilter = searchParams.get('status') || 'active'
  const [search, setSearch] = useState(urlSearch)
  const [users, setUsers] = useState([])
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 0 })
  const [selectedId, setSelectedId] = useState(null)
  const [selectedUser, setSelectedUser] = useState(null)
  const [editForm, setEditForm] = useState({ full_name: '', email: '', role: 'user' })
  const [editErrors, setEditErrors] = useState({})
  const [createForm, setCreateForm] = useState(blankAccount)
  const [createErrors, setCreateErrors] = useState({})
  const [showCreate, setShowCreate] = useState(false)
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [creating, setCreating] = useState(false)
  const [pageError, setPageError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [notice, setNotice] = useState(null)
  const [retryKey, setRetryKey] = useState(0)
  const listRequest = useRef(0)

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setSearch(urlSearch)
  }, [urlSearch])

  useEffect(() => {
    if (search === urlSearch) return undefined
    const timeout = window.setTimeout(() => {
      const next = new URLSearchParams(query)
      if (search.trim()) next.set('q', search.trim())
      else next.delete('q')
      next.delete('page')
      setSearchParams(next)
    }, 350)
    return () => window.clearTimeout(timeout)
  }, [query, search, setSearchParams, urlSearch])

  useEffect(() => {
    const controller = new AbortController()
    const requestId = ++listRequest.current
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    setPageError('')
    const params = Object.fromEntries(new URLSearchParams(query))
    if (!params.role) params.role = 'all'
    if (!params.status) params.status = 'active'
    adminApi.listUsers(params, controller.signal)
      .then((payload) => {
        if (requestId !== listRequest.current) return
        setUsers(payload.users)
        setPagination(payload.pagination)
        setSelectedId((current) => {
          if (current && payload.users.some((account) => String(account.user_id) === String(current))) return current
          return payload.users[0]?.user_id || null
        })
      })
      .catch((error) => {
        if (error.name !== 'AbortError' && requestId === listRequest.current) {
          setPageError(error.message || 'Could not load users.')
        }
      })
      .finally(() => {
        if (requestId === listRequest.current) setLoading(false)
      })
    return () => controller.abort()
  }, [query, retryKey])

  useEffect(() => {
    if (!selectedId) {
      // oxlint-disable-next-line react/set-state-in-effect
      setSelectedUser(null)
      return undefined
    }
    const controller = new AbortController()
    // oxlint-disable-next-line react/set-state-in-effect
    setDetailLoading(true)
    setDetailError('')
    setEditErrors({})
    adminApi.getUser(selectedId, controller.signal)
      .then(({ user }) => {
        setSelectedUser(user)
        setEditForm({ full_name: user.full_name, email: user.email, role: user.role })
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setDetailError(error.message || 'Could not load this user.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false)
      })
    return () => controller.abort()
  }, [selectedId, retryKey])

  function refresh({ clearSelection = false } = {}) {
    if (clearSelection) {
      setSelectedId(null)
      setSelectedUser(null)
    }
    setRetryKey((value) => value + 1)
  }

  function setFilter(name, value, defaultValue) {
    const next = new URLSearchParams(query)
    if (value !== defaultValue) next.set(name, value)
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

  function validateAccount(form, includesPassword) {
    const errors = {}
    if (form.full_name.trim().length < 2) errors.full_name = 'Enter at least 2 characters.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Enter a valid email address.'
    if (!['user', 'admin'].includes(form.role)) errors.role = 'Choose a role.'
    if (includesPassword) {
      if (Array.from(form.password).length < 8) errors.password = 'Use at least 8 characters.'
      else if (new TextEncoder().encode(form.password).length > 72) errors.password = 'Use no more than 72 bytes.'
    }
    return errors
  }

  async function createUser(event) {
    event.preventDefault()
    const errors = validateAccount(createForm, true)
    setCreateErrors(errors)
    if (Object.keys(errors).length) return
    setCreating(true)
    setNotice(null)
    try {
      const { user } = await adminApi.createUser({
        ...createForm,
        full_name: createForm.full_name.trim(),
        email: createForm.email.trim(),
      })
      setCreateForm(blankAccount)
      setShowCreate(false)
      setNotice({ type: 'success', text: `${user.full_name}'s verified account was created.` })
      refresh({ clearSelection: true })
    } catch (error) {
      setCreateErrors(error.fieldErrors || {})
      setNotice({ type: 'error', text: error.message || 'Could not create this user.' })
    } finally {
      setCreating(false)
    }
  }

  async function saveUser(event) {
    event.preventDefault()
    if (!selectedUser) return
    const errors = validateAccount(editForm, false)
    setEditErrors(errors)
    if (Object.keys(errors).length) return
    const roleChanged = editForm.role !== selectedUser.role
    if (roleChanged) {
      const accepted = await confirm({
        title: 'Change this user’s role?',
        message: `${selectedUser.full_name} will change from ${selectedUser.role} to ${editForm.role}. Their existing session will end.`,
        confirmLabel: 'Change role',
        tone: editForm.role === 'user' ? 'danger' : 'primary',
      })
      if (!accepted) return
    }

    setSaving(true)
    setNotice(null)
    try {
      const { user } = await adminApi.updateUser(selectedUser.user_id, {
        full_name: editForm.full_name.trim(),
        email: editForm.email.trim(),
        role: editForm.role,
      })
      setSelectedUser((current) => ({ ...current, ...user }))
      setNotice({ type: 'success', text: `${user.full_name}'s account was updated.` })
      refresh()
    } catch (error) {
      setEditErrors(error.fieldErrors || {})
      setNotice({ type: 'error', text: error.message || 'Could not update this user.' })
    } finally {
      setSaving(false)
    }
  }

  async function deleteUser() {
    if (!selectedUser) return
    const counts = selectedUser.related_records || { reports: 0, claims: 0 }
    const accepted = await confirm({
      title: 'Soft-delete this account?',
      message: `${selectedUser.full_name} (${selectedUser.email}) will lose access immediately. Their ${counts.reports} report(s) and ${counts.claims} claim(s) will remain under “Deleted user”.`,
      confirmLabel: 'Delete account',
      tone: 'danger',
    })
    if (!accepted) return
    setSaving(true)
    setNotice(null)
    try {
      await adminApi.deleteUser(selectedUser.user_id)
      setNotice({ type: 'success', text: `${selectedUser.full_name}'s account was soft-deleted. Their records were kept.` })
      refresh({ clearSelection: true })
    } catch (error) {
      setNotice({ type: 'error', text: error.message || 'Could not delete this user.' })
    } finally {
      setSaving(false)
    }
  }

  async function restoreUser() {
    if (!selectedUser) return
    const accepted = await confirm({
      title: 'Restore this account?',
      message: `${selectedUser.full_name} (${selectedUser.email}) will be able to sign in again with their existing password.`,
      confirmLabel: 'Restore account',
    })
    if (!accepted) return
    setSaving(true)
    setNotice(null)
    try {
      await adminApi.restoreUser(selectedUser.user_id)
      setNotice({ type: 'success', text: `${selectedUser.full_name}'s account was restored.` })
      refresh({ clearSelection: true })
    } catch (error) {
      setNotice({ type: 'error', text: error.message || 'Could not restore this user.' })
    } finally {
      setSaving(false)
    }
  }

  const selectedIsSelf = String(selectedUser?.user_id) === String(signedInAdmin?.user_id)

  return (
    <AdminShell active="users">
      {confirmationDialog}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Administration</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-deep">Users</h1>
          <p className="mt-2 text-sm text-ink/65">Create accounts, manage access, and safely retain report history.</p>
        </div>
        <button className="min-h-11 rounded-lg bg-primary px-5 text-sm font-bold text-white" onClick={() => { setShowCreate((value) => !value); setCreateErrors({}) }} type="button">
          {showCreate ? 'Close form' : 'Create user'}
        </button>
      </header>

      {notice && (
        <p className={`mt-5 rounded-lg border px-4 py-3 text-sm ${notice.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`} role={notice.type === 'error' ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}

      {showCreate && (
        <form className="mt-6 rounded-xl border border-ink/10 bg-white p-5 shadow-sm" onSubmit={createUser}>
          <h2 className="text-xl font-bold text-deep">Create a verified account</h2>
          <p className="mt-1 text-sm text-ink/60">Accounts created here do not need email OTP verification.</p>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <label className="text-sm font-semibold">Full name
              <input aria-invalid={Boolean(createErrors.full_name)} className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 px-3" onChange={(event) => setCreateForm({ ...createForm, full_name: event.target.value })} value={createForm.full_name} />
              <FieldError id="create-name-error">{createErrors.full_name}</FieldError>
            </label>
            <label className="text-sm font-semibold">Email
              <input aria-invalid={Boolean(createErrors.email)} className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 px-3" onChange={(event) => setCreateForm({ ...createForm, email: event.target.value })} type="email" value={createForm.email} />
              <FieldError id="create-email-error">{createErrors.email}</FieldError>
            </label>
            <label className="text-sm font-semibold">Temporary password
              <input aria-invalid={Boolean(createErrors.password)} className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 px-3" onChange={(event) => setCreateForm({ ...createForm, password: event.target.value })} type="password" value={createForm.password} />
              <FieldError id="create-password-error">{createErrors.password}</FieldError>
            </label>
            <label className="text-sm font-semibold">Role
              <select className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 bg-white px-3" onChange={(event) => setCreateForm({ ...createForm, role: event.target.value })} value={createForm.role}>
                <option value="user">User</option><option value="admin">Administrator</option>
              </select>
            </label>
          </div>
          <button className="mt-5 min-h-11 rounded-lg bg-primary px-5 text-sm font-bold text-white disabled:opacity-60" disabled={creating} type="submit">{creating ? 'Creating...' : 'Create verified account'}</button>
        </form>
      )}

      <section className="mt-6 grid gap-4 rounded-xl border border-ink/10 bg-white p-4 shadow-sm sm:p-5 md:grid-cols-3">
        <label className="text-sm font-semibold">Search name or email
          <input className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 px-3" onChange={(event) => setSearch(event.target.value)} placeholder="Search users" type="search" value={search} />
        </label>
        <label className="text-sm font-semibold">Role
          <select className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 bg-white px-3" onChange={(event) => setFilter('role', event.target.value, 'all')} value={roleFilter}>
            <option value="all">All roles</option><option value="user">Users</option><option value="admin">Administrators</option>
          </select>
        </label>
        <label className="text-sm font-semibold">Status
          <select className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 bg-white px-3" onChange={(event) => setFilter('status', event.target.value, 'active')} value={statusFilter}>
            <option value="active">Active</option><option value="deleted">Deleted</option><option value="all">Active and deleted</option>
          </select>
        </label>
      </section>

      {pageError ? (
        <section className="mt-6 rounded-xl border border-red-200 bg-white p-8 text-center" role="alert">
          <h2 className="text-xl font-bold text-deep">Users could not be loaded</h2>
          <p className="mt-2 text-sm text-red-800">{pageError}</p>
          <button className="mt-5 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white" onClick={() => refresh()} type="button">Try again</button>
        </section>
      ) : loading ? (
        <div className="mt-6"><LoadingRows /></div>
      ) : users.length === 0 ? (
        <section className="mt-6 rounded-xl bg-white p-10 text-center shadow-sm">
          <h2 className="text-xl font-bold text-deep">No users found</h2>
          <p className="mt-2 text-sm text-ink/65">Try a different search or filter.</p>
        </section>
      ) : (
        <div className="mt-6 grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <section className="min-w-0 rounded-xl border border-ink/10 bg-white shadow-sm">
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead className="bg-light text-xs uppercase tracking-wide text-ink/60"><tr><th className="px-4 py-3">User</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Created</th><th className="px-4 py-3">Action</th></tr></thead>
                <tbody className="divide-y divide-ink/10">
                  {users.map((account) => (
                    <tr className={String(selectedId) === String(account.user_id) ? 'bg-light/70' : 'hover:bg-light/40'} key={account.user_id}>
                      <td className="px-4 py-4"><p className="font-bold text-deep">{account.full_name}</p><p className="mt-1 break-all text-xs text-ink/60">{account.email}</p></td>
                      <td className="px-4 py-4"><RoleBadge role={account.role} /></td>
                      <td className="px-4 py-4"><StatusBadge deleted={Boolean(account.deleted_at)} /></td>
                      <td className="px-4 py-4">{formatDate(account.created_at)}</td>
                      <td className="px-4 py-4"><button className="font-bold text-primary underline underline-offset-4" onClick={() => setSelectedId(account.user_id)} type="button">View</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-ink/10 lg:hidden">
              {users.map((account) => (
                <li className="p-4" key={account.user_id}>
                  <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="break-words font-bold text-deep">{account.full_name}</h2><p className="mt-1 break-all text-sm text-ink/60">{account.email}</p></div><StatusBadge deleted={Boolean(account.deleted_at)} /></div>
                  <div className="mt-3"><RoleBadge role={account.role} /></div>
                  <button className="mt-4 min-h-11 w-full rounded-lg border border-primary px-4 text-sm font-bold text-primary" onClick={() => setSelectedId(account.user_id)} type="button">View user</button>
                </li>
              ))}
            </ul>
            {pagination.total_pages > 1 && (
              <nav aria-label="User pages" className="flex items-center justify-between gap-3 border-t border-ink/10 p-4">
                <button className="min-h-10 rounded-lg border border-ink/20 px-4 text-sm font-semibold disabled:opacity-40" disabled={pagination.page <= 1} onClick={() => goToPage(pagination.page - 1)} type="button">Previous</button>
                <span className="text-center text-sm font-semibold">Page {pagination.page} of {pagination.total_pages}</span>
                <button className="min-h-10 rounded-lg border border-ink/20 px-4 text-sm font-semibold disabled:opacity-40" disabled={pagination.page >= pagination.total_pages} onClick={() => goToPage(pagination.page + 1)} type="button">Next</button>
              </nav>
            )}
          </section>

          <aside aria-live="polite" className="min-w-0 rounded-xl border border-ink/10 bg-white p-5 shadow-sm xl:sticky xl:top-6 xl:h-fit">
            {detailLoading ? <LoadingRows /> : detailError ? (
              <p className="rounded-lg bg-red-50 p-4 text-sm text-red-800" role="alert">{detailError}</p>
            ) : !selectedUser ? (
              <p className="py-10 text-center text-sm text-ink/60">Select a user to view and manage their account.</p>
            ) : (
              <div>
                <div className="flex flex-wrap gap-2"><RoleBadge role={selectedUser.role} /><StatusBadge deleted={Boolean(selectedUser.deleted_at)} />{selectedUser.email_verified && <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold uppercase text-emerald-900">Email verified</span>}</div>
                <h2 className="mt-5 break-words text-2xl font-bold text-deep">{selectedUser.full_name}</h2>
                <p className="mt-1 break-all text-sm text-ink/65">{selectedUser.email}</p>
                <dl className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-light p-4 text-sm">
                  <div><dt className="font-bold text-ink/55">Reports retained</dt><dd className="mt-1 text-xl font-bold text-deep">{selectedUser.related_records?.reports ?? 0}</dd></div>
                  <div><dt className="font-bold text-ink/55">Claims retained</dt><dd className="mt-1 text-xl font-bold text-deep">{selectedUser.related_records?.claims ?? 0}</dd></div>
                  <div className="col-span-2"><dt className="font-bold text-ink/55">Created</dt><dd className="mt-1">{formatDate(selectedUser.created_at)}</dd></div>
                </dl>

                {selectedUser.deleted_at ? (
                  <div className="mt-5">
                    <p className="rounded-lg bg-ink/5 p-3 text-sm text-ink/75">Deleted on {formatDate(selectedUser.deleted_at)}. Reports and claims remain linked to a Deleted user label.</p>
                    <button className="mt-4 min-h-12 w-full rounded-lg bg-primary px-4 text-sm font-bold text-white disabled:opacity-60" disabled={saving} onClick={restoreUser} type="button">{saving ? 'Restoring...' : 'Restore account'}</button>
                  </div>
                ) : (
                  <form className="mt-5" onSubmit={saveUser}>
                    <label className="block text-sm font-semibold">Full name
                      <input aria-invalid={Boolean(editErrors.full_name)} className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 px-3" onChange={(event) => setEditForm({ ...editForm, full_name: event.target.value })} value={editForm.full_name} />
                      <FieldError id="edit-name-error">{editErrors.full_name}</FieldError>
                    </label>
                    <label className="mt-4 block text-sm font-semibold">Email
                      <input aria-invalid={Boolean(editErrors.email)} className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 px-3" onChange={(event) => setEditForm({ ...editForm, email: event.target.value })} type="email" value={editForm.email} />
                      <FieldError id="edit-email-error">{editErrors.email}</FieldError>
                    </label>
                    <label className="mt-4 block text-sm font-semibold">Role
                      <select className="mt-2 min-h-11 w-full rounded-lg border border-ink/20 bg-white px-3" disabled={selectedIsSelf} onChange={(event) => setEditForm({ ...editForm, role: event.target.value })} value={editForm.role}>
                        <option value="user">User</option><option value="admin">Administrator</option>
                      </select>
                    </label>
                    {selectedIsSelf && <p className="mt-2 text-xs text-ink/60">You cannot demote or delete your signed-in account.</p>}
                    <button className="mt-5 min-h-12 w-full rounded-lg bg-primary px-4 text-sm font-bold text-white disabled:opacity-60" disabled={saving} type="submit">{saving ? 'Saving...' : 'Save changes'}</button>
                    <button className="mt-3 min-h-12 w-full rounded-lg border border-red-300 px-4 text-sm font-bold text-red-700 disabled:cursor-not-allowed disabled:opacity-40" disabled={saving || selectedIsSelf} onClick={deleteUser} type="button">Soft-delete account</button>
                  </form>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </AdminShell>
  )
}

export { AdminUsersPage }
