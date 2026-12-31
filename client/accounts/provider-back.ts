import { useEffect, useState } from 'react'
import { authConfig, type AuthConfig } from './account.ts'

const askAgainMs = 10_000

/**
 * Asks for config again every 10 seconds while its OIDC provider can't be reached, so its button works once it is back
 * without a reload. (The server says so too while a provider is only slow to answer: it lets a page wait 2 seconds for
 * it, server/auth/oidc.ts.)
 */
export function useProviderBack(config: AuthConfig | null | undefined, setConfig: (config: AuthConfig) => void) {
  const away = config?.oidc?.available === false
  useEffect(() => {
    if (!away) return
    const timer = setInterval(() => void authConfig().then((answer) => answer && setConfig(answer)), askAgainMs)
    return () => clearInterval(timer)
  }, [away, setConfig])
}

/**
 * How one can sign in here, asked as the part appears (not with ask false) and again while the provider is away
 * (useProviderBack). Undefined until answered.
 */
export function useAuthConfig(ask = true) {
  const [config, setConfig] = useState<AuthConfig>()
  useProviderBack(config, setConfig)
  useEffect(() => {
    if (ask) void authConfig().then(setConfig)
  }, [])
  return config
}
