const eventName = 'nagotcha:session-expired'
const noticeKey = 'nagotcha_session_notice'
const returnKey = 'nagotcha_return_to'

export function notifySessionExpired() {
  if (typeof window === 'undefined') return
  const path = `${window.location.pathname}${window.location.search}`
  if (!path.startsWith('/login')) {
    window.sessionStorage.setItem(noticeKey, 'Your session expired. Sign in again to continue.')
    window.sessionStorage.setItem(returnKey, path)
  }
  window.dispatchEvent(new Event(eventName))
}

export function consumeSessionRedirect() {
  if (typeof window === 'undefined') return { notice: '', returnTo: '' }
  const result = {
    notice: window.sessionStorage.getItem(noticeKey) || '',
    returnTo: window.sessionStorage.getItem(returnKey) || '',
  }
  window.sessionStorage.removeItem(noticeKey)
  window.sessionStorage.removeItem(returnKey)
  return result
}

export { eventName as sessionExpiredEvent }
