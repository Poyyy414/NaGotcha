import { useCallback, useEffect, useRef, useState } from 'react'
import { ConfirmDialog } from './ConfirmDialog.jsx'

function useConfirmDialog() {
  const [request, setRequest] = useState(null)
  const resolver = useRef(null)

  const answer = useCallback((accepted) => {
    resolver.current?.(accepted)
    resolver.current = null
    setRequest(null)
  }, [])

  const confirm = useCallback((options) => new Promise((resolve) => {
    resolver.current?.(false)
    resolver.current = resolve
    setRequest(options)
  }), [])

  useEffect(() => () => resolver.current?.(false), [])

  return {
    confirm,
    confirmationDialog: <ConfirmDialog onAnswer={answer} request={request} />,
  }
}

export { useConfirmDialog }
