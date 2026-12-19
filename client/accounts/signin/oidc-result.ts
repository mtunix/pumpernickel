// What the server's OIDC callback said (server/auth/oidc.ts): it sends the browser to a page of the app with
// ?oidc=<code> when something went wrong (or a login was linked). The page shows the code's message (only known codes:
// never text from the address) and takes the parameter out of the address, so a reload doesn't show it again.
import { useLayoutEffect, useState } from 'react'
import { useT } from '../../i18n/index.ts'

/** The code in the address, if any; taken out of it once shown. */
export function useOidcResult(): string | undefined {
  const [code] = useState(() => new URLSearchParams(window.location.search).get('oidc') ?? undefined)
  // (Before the page is painted: it is out of the address as soon as its message shows.)
  useLayoutEffect(() => {
    if (!code) return
    const url = new URL(window.location.href)
    url.searchParams.delete('oidc')
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  }, [code])
  return code
}

/** The message of a code (an unknown one: "did not work"). */
export function useOidcMessage(code: string | undefined) {
  const results = useT().account.oidc.results
  return code ? (results[code] ?? results.failed) : ''
}
