import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

function ConfirmDialog({ request, onAnswer }) {
  const confirmButton = useRef(null)
  const dialog = useRef(null)

  useEffect(() => {
    if (!request) return undefined
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.requestAnimationFrame(() => confirmButton.current?.focus())

    function handleKeyDown(event) {
      if (event.key === 'Escape') onAnswer(false)
      if (event.key === 'Tab') {
        const buttons = [...(dialog.current?.querySelectorAll('button') || [])]
        const first = buttons[0]
        const last = buttons.at(-1)
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus?.()
    }
  }, [onAnswer, request])

  if (!request) return null
  const danger = request.tone === 'danger'

  return createPortal(
    <div className="confirm-dialog__backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onAnswer(false) }}>
      <section aria-describedby="confirm-dialog-description" aria-labelledby="confirm-dialog-title" aria-modal="true" className="confirm-dialog" ref={dialog} role="alertdialog">
        <div className={`confirm-dialog__icon${danger ? ' confirm-dialog__icon--danger' : ''}`} aria-hidden="true">
          {danger ? '!' : '✓'}
        </div>
        <div className="confirm-dialog__copy">
          <p className="confirm-dialog__eyebrow">Please confirm</p>
          <h2 id="confirm-dialog-title">{request.title}</h2>
          <p id="confirm-dialog-description">{request.message}</p>
        </div>
        <div className="confirm-dialog__actions">
          <button className="confirm-dialog__cancel" onClick={() => onAnswer(false)} type="button">{request.cancelLabel || 'Cancel'}</button>
          <button className={danger ? 'confirm-dialog__confirm confirm-dialog__confirm--danger' : 'confirm-dialog__confirm'} onClick={() => onAnswer(true)} ref={confirmButton} type="button">
            {request.confirmLabel || 'Confirm'}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  )
}

export { ConfirmDialog }
