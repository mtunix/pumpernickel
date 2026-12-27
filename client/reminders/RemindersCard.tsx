import { useState } from 'react'
import { BellRing, CircleAlert, CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { withoutSent } from '../common/unsaved.ts'
import { useT } from '../i18n/index.ts'

export type Reminders = {
  enabled: boolean
  serverUrl: string | null // null = defaultServerUrl (NTFY_URL on the server)
  topic: string
  weighInBy: string | null // "HH:MM"; null = that reminder off
  loggedBy: string | null
  defaultServerUrl: string | null
}

/** Reminders via ntfy (server/reminders/reminders.ts): off by default; the server checks once a minute. */
export function RemindersCard() {
  const read = usePageData<Reminders>('/api/reminders')
  const [answered, setAnswered] = useState<Reminders>() // as saved here
  const [changed, setChanged] = useState<Partial<Reminders>>({}) // not saved yet: shown over it
  const stored = answered ?? read.data
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()
  const t = useT()
  const r = t.settings.reminders

  if (!stored) return null
  const form = { ...stored, ...changed }
  const unsaved = (Object.keys(changed) as (keyof Reminders)[]).some((key) => changed[key] !== stored[key])

  const change = (patch: Partial<Reminders>) => (setChanged({ ...changed, ...patch }), setMessage(undefined))

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    try {
      const { defaultServerUrl: _, ...settings } = form
      setAnswered(await api.put<Reminders>('/api/reminders', settings))
      setChanged((changed) => withoutSent(changed, form))
      setMessage({ text: t.common.saved })
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true })
    }
  }

  async function test() {
    try {
      await api.post('/api/reminders/test', {})
      setMessage({ text: r.testSent })
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true })
    }
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{r.title}</h2>
        <CardDescription>{r.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={submit} aria-label={r.title}>
          <label className="flex min-h-8 items-center justify-between gap-2 text-sm font-medium">
            {r.on}
            <Switch checked={form.enabled} onCheckedChange={(enabled) => change({ enabled })} aria-label={r.on} />
          </label>
          {form.enabled && (
            <>
              <p className="text-sm text-muted-foreground">{r.how}</p>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{r.server}</span>
                <Input
                  type="url"
                  value={form.serverUrl ?? ''}
                  placeholder={form.defaultServerUrl ?? 'http://localhost:8080'}
                  onChange={(e) => change({ serverUrl: e.target.value || null })}
                />
                {form.defaultServerUrl && <span className="text-xs text-muted-foreground">{r.serverDefault(form.defaultServerUrl)}</span>}
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{r.topic}</span>
                <Input value={form.topic} onChange={(e) => change({ topic: e.target.value })} required pattern="[\-_A-Za-z0-9]{1,64}" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{r.weighInBy}</span>
                  <Input type="time" value={form.weighInBy ?? ''} onChange={(e) => change({ weighInBy: e.target.value || null })} />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{r.loggedBy}</span>
                  <Input type="time" value={form.loggedBy ?? ''} onChange={(e) => change({ loggedBy: e.target.value || null })} />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">{r.emptyTime}</p>
            </>
          )}
          {message && (message.error || !unsaved) && (
            <p role="status" className={`flex items-center gap-1.5 text-sm ${message.error ? 'text-destructive' : 'text-success'}`}>
              {message.error ? <CircleAlert className="size-4 shrink-0" aria-hidden /> : <CircleCheck className="size-4 shrink-0" aria-hidden />}
              {message.text}
            </p>
          )}
          {/* Off and saved so: nothing to save or to test. */}
          {(form.enabled || unsaved) && (
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={!unsaved}>
                {r.save}
              </Button>
              {form.enabled && (
                // It goes by what is saved, so not before Save.
                <Button type="button" variant="ghost" onClick={test} disabled={unsaved}>
                  <BellRing /> {r.test}
                </Button>
              )}
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  )
}
