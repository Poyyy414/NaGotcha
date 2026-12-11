import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AuthProvider } from './AuthContext.jsx'
import { ForgotPasswordPage, LoginPage, ResetPasswordPage, SignupPage, VerifyEmailPage } from './AuthPages.jsx'
import { ProtectedRoute } from './ProtectedRoute.jsx'
import { AdminItemsPage } from './AdminItemsPage.jsx'
import { AdminClaimsPage } from './AdminClaimsPage.jsx'
import { AdminUsersPage } from './AdminUsersPage.jsx'
import { ProfilePage } from './ProfilePage.jsx'
import { WorkspaceLayout } from './WorkspaceLayout.jsx'
import { BrowseItemsPage, ItemDetailsPage, MyClaimsPage, MyReportsPage, ReportItemPage } from './ItemsPages.jsx'
import { useAuth } from './useAuth.js'

function landingPath(user) { return user ? '/home' : '/login' }

function LoadingScreen() {
  return <main className="grid min-h-screen place-items-center bg-light px-6 text-ink"><p className="text-sm font-medium" role="status">Checking your session...</p></main>
}

function HomePage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')

  function searchItems(event) {
    event.preventDefault()
    navigate(search.trim() ? `/browse?q=${encodeURIComponent(search.trim())}` : '/browse')
  }

  return (
    <WorkspaceLayout>
      <section className="home-hero">
        <div className="home-hero__copy">
          <p className="user-eyebrow">NCF community lost &amp; found</p>
          <h1>A better way to bring <span>lost things home.</span></h1>
          <p>Search verified campus reports or let the NCF community know what you have lost or found.</p>
          <form className="home-search" onSubmit={searchItems} role="search">
            <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="5.5" stroke="currentColor" strokeWidth="2" /><path d="m15 15 4 4" stroke="currentColor" strokeLinecap="round" strokeWidth="2" /></svg>
            <label className="sr-only" htmlFor="home-search">Search item reports</label>
            <input id="home-search" maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder="Search wallets, IDs, gadgets, keys, and more..." type="search" value={search} />
            <button type="submit">Search</button>
          </form>
          <div className="home-hero__actions">
            <Link className="user-button user-button--primary" to="/browse">Browse found items</Link>
            <Link className="user-button user-button--secondary" to="/report">+ Report an item</Link>
            {user.role === 'admin' && <Link className="user-button user-button--secondary" to="/admin">Open admin area</Link>}
          </div>
        </div>
        <div aria-hidden="true" className="campus-board">
          <div className="campus-board__head"><span>NCF CAMPUS DESK</span><b>OPEN</b></div>
          <div className="campus-board__map"><span className="campus-board__route campus-board__route--one" /><span className="campus-board__route campus-board__route--two" /><i className="campus-board__point campus-board__point--library">L</i><i className="campus-board__point campus-board__point--court">C</i><i className="campus-board__point campus-board__point--center">⌕</i><small className="campus-board__label campus-board__label--library">LIBRARY</small><small className="campus-board__label campus-board__label--court">COVERED COURT</small></div>
          <div className="campus-board__foot"><span>✓ Community verified</span><small>REPORT · MATCH · RETURN</small></div>
        </div>
      </section>

      <section aria-labelledby="how-title" className="how-section">
        <div className="how-section__heading"><p className="user-eyebrow">Simple &amp; secure</p><h2 id="how-title">How NaGotcha! works</h2></div>
        <div className="how-steps">
          {[
            ['1', 'Report it', 'Share what you lost or found with the NCF community.'],
            ['2', 'Find a match', 'Browse verified listings and provide identifying details.'],
            ['3', 'Get it back', 'Admins verify ownership and coordinate a safe handover.'],
          ].map(([number, title, description]) => <article className="how-step" key={number}><span>{number}</span><h3>{title}</h3><p>{description}</p></article>)}
        </div>
      </section>
    </WorkspaceLayout>
  )
}

function NotFoundPage() {
  const { user } = useAuth()
  return (
    <WorkspaceLayout>
      <section className="mx-auto max-w-2xl rounded-2xl bg-white p-8 text-center shadow-sm sm:p-12">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-primary">404</p><h1 className="mt-3 text-3xl font-bold text-deep">Page not found</h1><p className="mt-3 text-sm leading-6 text-ink/70">The page may have moved, or the address may be incorrect.</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row"><Link className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-bold text-white" to={user ? '/home' : '/browse'}>{user ? 'Go home' : 'Browse items'}</Link>{user && <Link className="inline-flex min-h-11 items-center justify-center rounded-lg border border-primary px-5 text-sm font-bold text-primary" to="/browse">Browse items</Link>}</div>
      </section>
    </WorkspaceLayout>
  )
}

function RouteTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    const title = pathname === '/home' ? 'Home'
      : pathname === '/browse' ? 'Browse Items'
      : pathname.startsWith('/items/') ? 'Item Details'
      : pathname === '/report' ? 'Report an Item'
      : pathname.startsWith('/my-reports/') ? 'Edit Report'
      : pathname === '/my-reports' ? 'My Reports'
      : pathname === '/my-claims' ? 'My Claims'
      : pathname === '/profile' ? 'Profile'
      : pathname === '/login' ? 'Sign In'
      : pathname === '/signup' ? 'Create Account'
      : pathname.startsWith('/admin/claims') ? 'Admin Claim Review'
      : pathname.startsWith('/admin/items') ? 'Admin Item Review'
      : pathname.startsWith('/admin/users') ? 'Admin Users'
      : pathname === '/admin' ? 'Administration'
      : pathname.includes('password') ? 'Password Recovery'
      : pathname === '/verify-email' ? 'Verify Email'
      : 'Page Not Found'
    document.title = `${title} | NaGotcha!`
  }, [pathname])
  return null
}

function AppRoutes() {
  const { loading, user } = useAuth()
  if (loading) return <LoadingScreen />
  return (
    <><RouteTitle /><Routes>
      <Route path="/" element={<Navigate replace to={landingPath(user)} />} />
      <Route path="/login" element={user ? <Navigate replace to={landingPath(user)} /> : <LoginPage />} />
      <Route path="/signup" element={user ? <Navigate replace to={landingPath(user)} /> : <SignupPage />} />
      <Route path="/verify-email" element={user ? <Navigate replace to={landingPath(user)} /> : <VerifyEmailPage />} />
      <Route path="/forgot-password" element={user ? <Navigate replace to={landingPath(user)} /> : <ForgotPasswordPage />} />
      <Route path="/reset-password" element={user ? <Navigate replace to={landingPath(user)} /> : <ResetPasswordPage />} />
      <Route path="/browse" element={<BrowseItemsPage />} />
      <Route path="/items/:id" element={<ItemDetailsPage />} />
      <Route path="/home" element={<ProtectedRoute><HomePage /></ProtectedRoute>} />
      <Route path="/report" element={<ProtectedRoute><ReportItemPage /></ProtectedRoute>} />
      <Route path="/my-reports" element={<ProtectedRoute><MyReportsPage /></ProtectedRoute>} />
      <Route path="/my-reports/:id/edit" element={<ProtectedRoute><ReportItemPage /></ProtectedRoute>} />
      <Route path="/my-claims" element={<ProtectedRoute><MyClaimsPage /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
      <Route path="/admin" element={<Navigate replace to="/admin/claims" />} />
      <Route path="/admin/claims" element={<ProtectedRoute allowedRole="admin"><AdminClaimsPage /></ProtectedRoute>} />
      <Route path="/admin/items" element={<ProtectedRoute allowedRole="admin"><AdminItemsPage /></ProtectedRoute>} />
      <Route path="/admin/users" element={<ProtectedRoute allowedRole="admin"><AdminUsersPage /></ProtectedRoute>} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes></>
  )
}

export default function App() {
  return <BrowserRouter><AuthProvider><AppRoutes /></AuthProvider></BrowserRouter>
}
