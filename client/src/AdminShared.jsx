import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BrandLogo } from './BrandLogo.jsx'
import { useAuth } from './useAuth.js'
import { StatusBadge } from './StatusBadge.jsx'

function ReviewBadge({ status, kind = 'review' }) {
  const mapped = kind === 'claim'
    ? (status === 'approved' ? 'claim-approved' : status === 'rejected' ? 'claim-rejected' : 'pending')
    : (status === 'pending' ? 'pending-review' : status)
  return <StatusBadge status={mapped} />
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

function adminNavClass(active) {
  return `rounded-lg px-4 py-3 text-sm font-semibold ${
    active ? 'bg-white/10 text-white' : 'text-white/80 hover:bg-white/10 hover:text-white'
  }`
}

function AdminShell({ active, children }) {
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
        <Link className="inline-flex items-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold" to="/admin/claims"><BrandLogo inverse /></Link>
        <p className="mt-1 pl-11 text-[0.65rem] font-bold uppercase tracking-[0.2em] text-gold">Admin portal</p>
        <nav aria-label="Administrator navigation" className="mt-6 flex flex-wrap gap-2 lg:flex-col">
          <Link className={adminNavClass(false)} to="/home">Home</Link>
          <Link className={adminNavClass(active === 'claims')} to="/admin/claims">Claim reviews</Link>
          <Link className={adminNavClass(active === 'items')} to="/admin/items">Item reports</Link>
          <Link className={adminNavClass(active === 'users')} to="/admin/users">Users</Link>
          <Link className={adminNavClass(false)} to="/profile">Profile</Link>
          <Link className={adminNavClass(false)} to="/browse">Browse items</Link>
        </nav>
        <div className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4 lg:mt-auto">
          <p className="text-xs font-bold uppercase tracking-wide text-gold">Administrator access</p>
          <p className="mt-2 break-words text-sm font-semibold">{user.full_name || user.email}</p>
          <p className="mt-1 text-xs text-white/65">Review reports and claims, record handovers, and manage accounts.</p>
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
    <div className="space-y-3" role="status" aria-label="Loading records">
      {Array.from({ length: 5 }, (_, index) => <div className="h-16 animate-pulse rounded-lg bg-primary/10" key={index} />)}
    </div>
  )
}

export { AdminShell, LoadingRows, ReportPhoto, ReviewBadge }
