import { useEffect, useRef, useState } from 'react'
import { profileApi } from './profileApi.js'
import { WorkspaceLayout } from './WorkspaceLayout.jsx'
import { useAuth } from './useAuth.js'
import { useConfirmDialog } from './useConfirmDialog.jsx'

function formatDate(value) {
  if (!value) return 'Date unavailable'
  return new Intl.DateTimeFormat('en-PH', {
    day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date(value))
}

function focusError(form) {
  window.requestAnimationFrame(() => form?.querySelector('[aria-invalid="true"]')?.focus())
}

function ProfilePage() {
  const { refreshSession } = useAuth()
  const { confirm, confirmationDialog } = useConfirmDialog()
  const [profile, setProfile] = useState(null)
  const [name, setName] = useState('')
  const [passwords, setPasswords] = useState({ current_password: '', new_password: '', confirm_password: '' })
  const [nameError, setNameError] = useState('')
  const [passwordErrors, setPasswordErrors] = useState({})
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [notice, setNotice] = useState(null)
  const [retryKey, setRetryKey] = useState(0)
  const nameForm = useRef(null)
  const passwordForm = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true)
    setPageError('')
    profileApi.get(controller.signal)
      .then(({ profile: result }) => {
        setProfile(result)
        setName(result.full_name)
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setPageError(error.message || 'Could not load your profile.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [retryKey])

  async function updateName(event) {
    event.preventDefault()
    const cleanName = name.trim().replace(/\s+/g, ' ')
    if (cleanName.length < 2 || cleanName.length > 100) {
      setNameError('Enter a name between 2 and 100 characters.')
      focusError(nameForm.current)
      return
    }
    setSavingName(true)
    setNameError('')
    setNotice(null)
    try {
      const { profile: result } = await profileApi.updateName(cleanName)
      setProfile(result)
      setName(result.full_name)
      await refreshSession()
      setNotice({ type: 'success', text: 'Your name was updated.' })
    } catch (error) {
      setNameError(error.fieldErrors?.full_name || '')
      setNotice({ type: 'error', text: error.message || 'Could not update your name.' })
      focusError(nameForm.current)
    } finally {
      setSavingName(false)
    }
  }

  async function changePassword(event) {
    event.preventDefault()
    const errors = {}
    if (!passwords.current_password) errors.current_password = 'Enter your current password.'
    if (Array.from(passwords.new_password).length < 8) errors.new_password = 'Use at least 8 characters.'
    else if (new TextEncoder().encode(passwords.new_password).length > 72) errors.new_password = 'Use no more than 72 bytes.'
    if (passwords.confirm_password !== passwords.new_password) errors.confirm_password = 'Passwords do not match.'
    if (passwords.new_password && passwords.new_password === passwords.current_password) errors.new_password = 'New password must differ from the current password.'
    setPasswordErrors(errors)
    if (Object.keys(errors).length) {
      focusError(passwordForm.current)
      return
    }
    const accepted = await confirm({
      title: 'Change your password?',
      message: 'Your other signed-in sessions will end. This browser will remain signed in.',
      confirmLabel: 'Change password',
    })
    if (!accepted) return

    setSavingPassword(true)
    setNotice(null)
    try {
      const result = await profileApi.changePassword(passwords)
      setPasswords({ current_password: '', new_password: '', confirm_password: '' })
      setPasswordErrors({})
      setNotice({ type: 'success', text: result.message })
    } catch (error) {
      setPasswordErrors(error.fieldErrors || {})
      setNotice({ type: 'error', text: error.message || 'Could not change your password.' })
      focusError(passwordForm.current)
    } finally {
      setSavingPassword(false)
    }
  }

  return (
    <WorkspaceLayout>
      {confirmationDialog}
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Your account</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-deep sm:text-4xl">Profile</h1>
        <p className="mt-2 text-sm leading-6 text-ink/70">Review your account details and keep your password secure.</p>
      </header>

      {notice && <p className={`mt-5 rounded-lg border px-4 py-3 text-sm ${notice.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-red-200 bg-red-50 text-red-900'}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
      {loading ? (
        <div className="mt-6 grid gap-5 md:grid-cols-2" role="status"><div className="h-64 animate-pulse rounded-2xl bg-white" /><div className="h-64 animate-pulse rounded-2xl bg-white" /><span className="sr-only">Loading profile...</span></div>
      ) : pageError ? (
        <section className="mt-6 rounded-2xl border border-red-200 bg-white p-8 text-center" role="alert"><h2 className="text-xl font-bold text-deep">Profile could not be loaded</h2><p className="mt-2 text-sm text-red-800">{pageError}</p><button className="mt-5 min-h-11 rounded-lg bg-primary px-5 text-sm font-bold text-white" onClick={() => setRetryKey((value) => value + 1)} type="button">Try again</button></section>
      ) : profile && (
        <>
        <section className="profile-identity-card mt-6 flex items-center gap-5 border p-5 sm:p-7">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-gold text-lg font-extrabold text-deep" aria-hidden="true">
            {profile.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
          </span>
          <div className="min-w-0"><h2 className="break-words text-2xl font-bold text-white">{profile.full_name}</h2><p className="mt-1 break-all text-sm text-white/75">{profile.email}</p><span className="mt-2 inline-flex rounded-full bg-gold px-3 py-1 text-xs font-bold uppercase text-deep">{profile.role === 'admin' ? 'Administrator' : 'Campus user'}</span></div>
        </section>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="text-2xl font-bold text-deep">Account information</h2>
            <dl className="mt-6 grid grid-cols-2 gap-4 rounded-xl bg-light p-4">
              <div><dt className="text-xs font-bold uppercase text-ink/55">Reports</dt><dd className="mt-1 text-2xl font-extrabold text-deep">{profile.counts.reports}</dd></div>
              <div><dt className="text-xs font-bold uppercase text-ink/55">Claims</dt><dd className="mt-1 text-2xl font-extrabold text-deep">{profile.counts.claims}</dd></div>
              <div className="col-span-2 border-t border-ink/10 pt-4"><dt className="text-xs font-bold uppercase text-ink/55">Member since</dt><dd className="mt-1 text-sm font-semibold">{formatDate(profile.member_since)}</dd></div>
            </dl>
            <form className="mt-6" noValidate onSubmit={updateName} ref={nameForm}>
              <h3 className="text-lg font-bold text-deep">Edit profile</h3>
              <label className="mt-4 block text-sm font-semibold" htmlFor="profile-name">Full name</label>
              <input aria-describedby={nameError ? 'profile-name-error' : 'profile-name-hint'} aria-invalid={Boolean(nameError)} className={`mt-2 min-h-12 w-full rounded-lg border px-3.5 outline-none focus-visible:ring-2 focus-visible:ring-primary/25 ${nameError ? 'border-red-500' : 'border-ink/20'}`} id="profile-name" maxLength={100} onChange={(event) => { setName(event.target.value); setNameError('') }} value={name} />
              <p className="mt-1 text-xs text-ink/60" id="profile-name-hint">Use 2 to 100 characters.</p>
              {nameError && <p className="mt-1 text-sm text-red-700" id="profile-name-error">{nameError}</p>}
              <label className="mt-4 block text-sm font-semibold" htmlFor="profile-email">Email address</label>
              <input className="mt-2 min-h-12 w-full rounded-lg border border-ink/15 bg-ink/5 px-3.5 text-ink/70" id="profile-email" readOnly value={profile.email} />
              <p className="mt-1 text-xs text-ink/60">Email cannot be changed in this prototype.</p>
              <button className="mt-5 min-h-12 rounded-lg bg-primary px-5 text-sm font-bold text-white disabled:opacity-60" disabled={savingName || name.trim() === profile.full_name} type="submit">{savingName ? 'Saving...' : 'Save name'}</button>
            </form>
          </section>

          <section className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="text-2xl font-bold text-deep">Change password</h2>
            <p className="mt-2 text-sm leading-6 text-ink/65">Changing your password ends other signed-in sessions while keeping this browser signed in.</p>
            <form className="mt-6 space-y-4" noValidate onSubmit={changePassword} ref={passwordForm}>
              {[
                ['current_password', 'Current password', 'current-password'],
                ['new_password', 'New password', 'new-password'],
                ['confirm_password', 'Confirm new password', 'new-password'],
              ].map(([field, label, autoComplete]) => (
                <div key={field}>
                  <label className="block text-sm font-semibold" htmlFor={field}>{label}</label>
                  <input aria-describedby={passwordErrors[field] ? `${field}-error` : undefined} aria-invalid={Boolean(passwordErrors[field])} autoComplete={autoComplete} className={`mt-2 min-h-12 w-full rounded-lg border px-3.5 outline-none focus-visible:ring-2 focus-visible:ring-primary/25 ${passwordErrors[field] ? 'border-red-500' : 'border-ink/20'}`} id={field} maxLength={72} onChange={(event) => { setPasswords((current) => ({ ...current, [field]: event.target.value })); setPasswordErrors((current) => ({ ...current, [field]: '' })) }} type="password" value={passwords[field]} />
                  {passwordErrors[field] && <p className="mt-1 text-sm text-red-700" id={`${field}-error`}>{passwordErrors[field]}</p>}
                </div>
              ))}
              <p className="text-xs leading-5 text-ink/60">New passwords must be at least 8 characters and no more than 72 bytes.</p>
              <button className="min-h-12 w-full rounded-lg bg-primary px-5 text-sm font-bold text-white disabled:opacity-60" disabled={savingPassword} type="submit">{savingPassword ? 'Changing password...' : 'Change password'}</button>
            </form>
          </section>
        </div>
        </>
      )}
    </WorkspaceLayout>
  )
}

export { ProfilePage }
