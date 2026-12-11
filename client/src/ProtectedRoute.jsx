import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './useAuth.js'

export function ProtectedRoute({ allowedRole, children }) {
  const { user } = useAuth()
  const location = useLocation()

  if (!user) {
    return <Navigate replace to="/login" state={{ from: `${location.pathname}${location.search}` }} />
  }

  if (allowedRole && user.role !== allowedRole) {
    return <Navigate replace to={user.role === 'admin' ? '/admin' : '/home'} />
  }

  return children
}
