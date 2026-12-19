// More → Account's devices signed in (AccountPage.tsx). Also formatMoment, as the cards show a moment.
import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { api } from '../common/api.ts'
import { formatMomentDate, formatTime } from '../common/dates.ts'
import { useT } from '../i18n/index.ts'
import { deviceOf } from '../common/user-agent.ts'
import { ErrorLine } from './DeleteCard.tsx'

/** A session of the person, as GET /api/auth/sessions answers (server/auth/auth.routes.ts). */
type Session = { id: string; current: boolean; userAgent: string | null; method: string; signedInAt: string; lastUsedAt: string; endsAt: string }

/** A moment as "16 Dec 2026, 20:01" (local time). */
export function formatMoment(iso: string) {
  const date = new Date(iso)
  return `${formatMomentDate(iso, 'short')}, ${formatTime(`${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`)}`
}

/** The person's sessions on every device (GET /api/auth/sessions), last used first; another one can be signed out. */
export function DevicesCard() {
  const t = useT().account.devices
  const [sessions, setSessions] = useState<Session[]>()
  const [error, setError] = useState('')

  const load = () =>
    api
      .get<Session[]>('/api/auth/sessions')
      .then(setSessions)
      .catch((e: Error) => setError(e.message))

  useEffect(() => {
    void load()
  }, [])

  async function end(id: string) {
    try {
      setError('')
      await api.delete(`/api/auth/sessions/${id}`)
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const nameOf = (session: Session) => {
    const { browser, system } = deviceOf(session.userAgent ?? '')
    return t.name(browser, system) || session.userAgent?.slice(0, 60) || t.unknown
  }

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {sessions && (
          <ul className="flex flex-col divide-y" aria-label={t.title}>
            {sessions.map((session) => (
              <li key={session.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="flex flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    {nameOf(session)}
                    {session.current && <Badge variant="secondary">{t.thisDevice}</Badge>}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t.lastUsed(formatMoment(session.lastUsedAt))} · {t.signedIn(formatMoment(session.signedInAt))}
                  </span>
                </span>
                {!session.current && (
                  <Button variant="outline" size="sm" aria-label={t.signOutNamed(nameOf(session))} onClick={() => void end(session.id)}>
                    {t.signOut}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <ErrorLine error={error} />
      </CardContent>
    </Card>
  )
}
