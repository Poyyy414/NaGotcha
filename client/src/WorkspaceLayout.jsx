import { useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { BrandLogo } from './BrandLogo.jsx'
import { useAuth } from './useAuth.js'

const COPYRIGHT_YEAR = new Date().getFullYear()

function navClass(active) {
  return `user-nav__link${active ? ' user-nav__link--active' : ''}`
}

function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'NC'
}

export function WorkspaceLayout({ children }) {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLogoutError('')
    setLoggingOut(true)
    try {
      await logout()
    } catch (error) {
      setLogoutError(error.message || 'Unable to log out. Please try again.')
      setLoggingOut(false)
    }
  }

  const activityActive = pathname.startsWith('/my-reports') || pathname.startsWith('/my-claims')
  const browseActive = pathname === '/browse' || pathname.startsWith('/items/')

  return (
    <div className="user-shell">
      <a className="sr-only z-50 rounded bg-white px-4 py-3 text-primary focus:not-sr-only focus:fixed focus:left-3 focus:top-3" href="#main-content">Skip to main content</a>
      <header className="user-header">
        <div className="user-container user-header__inner">
          <Link className="user-header__logo" to={user ? '/home' : '/browse'}><BrandLogo /></Link>
          <button aria-controls="main-navigation" aria-expanded={menuOpen} className="user-menu-button" onClick={() => setMenuOpen((open) => !open)} type="button">
            <span className="sr-only">{menuOpen ? 'Close navigation menu' : 'Open navigation menu'}</span>
            <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d={menuOpen ? 'm6 6 12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16'} stroke="currentColor" strokeLinecap="round" strokeWidth="2" /></svg>
          </button>
          <nav aria-label="Main navigation" className={`user-nav${menuOpen ? ' user-nav--open' : ''}`} id="main-navigation">
            {user && <NavLink className={({ isActive }) => navClass(isActive)} end onClick={() => setMenuOpen(false)} to="/home">Home</NavLink>}
            <Link aria-current={browseActive ? 'page' : undefined} className={navClass(browseActive)} onClick={() => setMenuOpen(false)} to="/browse">Browse Items</Link>
            {user && <>
              <NavLink className={({ isActive }) => navClass(isActive)} onClick={() => setMenuOpen(false)} to="/report">Report an Item</NavLink>
              <Link aria-current={activityActive ? 'page' : undefined} className={navClass(activityActive)} onClick={() => setMenuOpen(false)} to="/my-reports">My Activity</Link>
              <NavLink className={({ isActive }) => navClass(isActive)} onClick={() => setMenuOpen(false)} to="/profile">Profile</NavLink>
              {user.role === 'admin' && <NavLink className="user-nav__link" onClick={() => setMenuOpen(false)} to="/admin">Admin area</NavLink>}
              <button className="user-nav__mobile-logout" disabled={loggingOut} onClick={handleLogout} type="button">{loggingOut ? 'Logging out...' : 'Log out'}</button>
            </>}
            {!user && <>
              <NavLink className={({ isActive }) => navClass(isActive)} onClick={() => setMenuOpen(false)} to="/login">Sign in</NavLink>
              <NavLink className="user-nav__signup" onClick={() => setMenuOpen(false)} to="/signup">Create account</NavLink>
            </>}
          </nav>
          {user && <div className="user-header__account">
            <span className="user-avatar" aria-hidden="true">{initials(user.full_name)}</span>
            <span className="user-header__identity"><strong>{user.full_name?.split(' ')[0]}</strong><small>{user.role === 'admin' ? 'Administrator' : 'Campus user'}</small></span>
            <button aria-label="Log out" className="user-logout-button" disabled={loggingOut} onClick={handleLogout} title="Log out" type="button">
              <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M14 8l4 4-4 4M18 12H9" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" /></svg>
            </button>
          </div>}
        </div>
      </header>
      {logoutError && <p className="user-container user-logout-error" role="alert">{logoutError}</p>}
      <main className="user-container user-main" id="main-content" tabIndex="-1">{children}</main>
      <footer className="user-footer">
        <div className="user-container user-footer__inner"><BrandLogo inverse /><p>NCF Campus Lost and Found</p><small>© {COPYRIGHT_YEAR} NaGotcha! for Naga College Foundation</small></div>
      </footer>
    </div>
  )
}
