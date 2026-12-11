import { useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './AuthContext.jsx'
import {
  ForgotPasswordPage,
  LoginPage,
  ResetPasswordPage,
  SignupPage,
  VerifyEmailPage,
} from './AuthPages.jsx'
import { ProtectedRoute } from './ProtectedRoute.jsx'
import { AdminItemsPage } from './AdminItemsPage.jsx'
import {
  BrowseItemsPage,
  ItemDetailsPage,
  MyReportsPage,
  ReportItemPage,
} from './ItemsPages.jsx'
import { useAuth } from './useAuth.js'

function landingPath(user) {
  return user?.role === 'admin' ? '/admin/items' : '/home'
}

function LoadingScreen() {
  return (
    <main className="grid min-h-screen place-items-center bg-light px-6 text-ink">
      <p className="text-sm font-medium" role="status">Checking your session…</p>
    </main>
  )
}

function HomePage() {
  const { user, logout } = useAuth()
  return <PlaceholderPage title="Welcome to NaGotcha!" user={user} logout={logout} />
}

function PlaceholderPage({ title, user, logout }) {
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    setLogoutError('')
    try {
      await logout()
    } catch (error) {
      setLogoutError(error.message || 'Unable to log out. Please try again.')
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <main className="min-h-screen bg-light px-5 py-12 text-ink">
      <section className="mx-auto max-w-3xl rounded-2xl bg-white p-8 shadow-xl shadow-deep/10 sm:p-12">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-primary">NaGotcha!</p>
        <h1 className="mt-4 text-3xl font-bold text-deep">{title}</h1>
        <p className="mt-3 text-ink/75">
          Signed in as <span className="font-semibold">{user.full_name || user.email}</span>.
        </p>
        <p className="mt-2 text-sm text-ink/65">
          {user.role === 'user'
            ? 'Report a lost or found item, then manage your reports here.'
            : 'This is a placeholder page for administration tools.'}
        </p>
        {user.role === 'user' && (
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-white transition hover:bg-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              to="/report"
            >
              Report an item
            </Link>
            <Link
              className="rounded-lg border border-primary px-4 py-3 text-sm font-semibold text-primary transition hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              to="/my-reports"
            >
              My reports
            </Link>
          </div>
        )}
        {logoutError && (
          <p className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
            {logoutError}
          </p>
        )}
        <button
          className="mt-8 rounded-lg border border-primary px-5 py-3 font-semibold text-primary transition hover:bg-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60"
          disabled={loggingOut}
          onClick={handleLogout}
          type="button"
        >
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      </section>
    </main>
  )
}

function AppRoutes() {
  const { loading, user } = useAuth()

  if (loading) return <LoadingScreen />

  return (
    <Routes>
      <Route
        path="/"
        element={<Navigate replace to={user ? landingPath(user) : '/login'} />}
      />
      <Route
        path="/login"
        element={user ? <Navigate replace to={landingPath(user)} /> : <LoginPage />}
      />
      <Route
        path="/signup"
        element={user ? <Navigate replace to={landingPath(user)} /> : <SignupPage />}
      />
      <Route
        path="/verify-email"
        element={user ? <Navigate replace to={landingPath(user)} /> : <VerifyEmailPage />}
      />
      <Route
        path="/forgot-password"
        element={user ? <Navigate replace to={landingPath(user)} /> : <ForgotPasswordPage />}
      />
      <Route
        path="/reset-password"
        element={user ? <Navigate replace to={landingPath(user)} /> : <ResetPasswordPage />}
      />
      <Route path="/browse" element={<BrowseItemsPage />} />
      <Route path="/items/:id" element={<ItemDetailsPage />} />
      <Route
        path="/home"
        element={<ProtectedRoute allowedRole="user"><HomePage /></ProtectedRoute>}
      />
      <Route
        path="/report"
        element={<ProtectedRoute allowedRole="user"><ReportItemPage /></ProtectedRoute>}
      />
      <Route
        path="/my-reports"
        element={<ProtectedRoute allowedRole="user"><MyReportsPage /></ProtectedRoute>}
      />
      <Route
        path="/my-reports/:id/edit"
        element={<ProtectedRoute allowedRole="user"><ReportItemPage /></ProtectedRoute>}
      />
      <Route
        path="/admin"
        element={<Navigate replace to="/admin/items" />}
      />
      <Route
        path="/admin/items"
        element={<ProtectedRoute allowedRole="admin"><AdminItemsPage /></ProtectedRoute>}
      />
      <Route path="*" element={<Navigate replace to="/" />} />
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  )
}
