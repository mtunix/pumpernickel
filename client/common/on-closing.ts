import { useEffect, useRef } from 'react'

/**
 * Runs what is given when the page is closed or goes to the background: the last moment to send what is typed. (A phone
 * may close a page in the background without another word, so it is run then already.)
 */
export function useOnClosing(run: () => void) {
  const latest = useRef(run)
  latest.current = run
  useEffect(() => {
    const onClosing = () => latest.current()
    const onHidden = () => document.visibilityState === 'hidden' && onClosing()
    window.addEventListener('pagehide', onClosing)
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      window.removeEventListener('pagehide', onClosing)
      document.removeEventListener('visibilitychange', onHidden)
    }
  }, [])
}
