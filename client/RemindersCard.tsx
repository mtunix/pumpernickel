import { useEffect, useState } from 'react'
import { BellRing, CircleAlert, CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { api } from './api.ts'

export type Reminders = {
  enabled: boolean
  serverUrl: string | null // null = defaultServerUrl (NTFY_URL on the server)
  topic: string
  weighInBy: string | null // "HH:MM"; null = that reminder off
  loggedBy: string | null
  defaultServerUrl: string | null
}

/** Reminders via ntfy (server/reminders.ts): off by default; the server checks once a minute. */
export function RemindersCard() {
  const [form, setForm] = useState<Reminders>()
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()

  useEffect(() => {
    api.get<Reminders>('/api/reminders').then(setForm, () => {})
  }, [])

  if (!form) return null

  const change = (patch: Partial<Reminders>) => (setForm({ ...form, ...patch }), setMessage(undefined))

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    try {
      const { defaultServerUrl: _, ...settings } = form!
      setForm(await api.put<Reminders>('/api/reminders', settings))
      setMessage({ text: 'Saved.' })
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true })
    }
  }

  async function test() {
    try {
      await api.post('/api/reminders/test', {})
      setMessage({ text: 'Test message sent. It should be on the phone now.' })
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true })
    }
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Reminders</h2>
        <CardDescription>
          Push messages via ntfy (subscribe to the topic in the ntfy app): no weigh-in by a time, nothing logged by a time, and supplements not complete by their time (set per supplement under More → Supplements). At most one of each a day.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={submit} aria-label="Reminders">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch checked={form.enabled} onCheckedChange={(enabled) => change({ enabled })} aria-label="Reminders on" />
            Reminders on
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">ntfy server</span>
            <Input
              type="url"
              value={form.serverUrl ?? ''}
              placeholder={form.defaultServerUrl ?? 'http://localhost:8080'}
              onChange={(e) => change({ serverUrl: e.target.value || null })}
            />
            {form.defaultServerUrl && <span className="text-xs text-muted-foreground">Empty: {form.defaultServerUrl} (set on the server).</span>}
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Topic</span>
            <Input value={form.topic} onChange={(e) => change({ topic: e.target.value })} required pattern="[\-_A-Za-z0-9]{1,64}" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">No weigh-in by</span>
              <Input type="time" value={form.weighInBy ?? ''} onChange={(e) => change({ weighInBy: e.target.value || null })} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Nothing logged by</span>
              <Input type="time" value={form.loggedBy ?? ''} onChange={(e) => change({ loggedBy: e.target.value || null })} />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">An empty time switches that reminder off. A day marked complete counts as logged.</p>
          {message && (
            <p role="status" className={`flex items-center gap-1.5 text-sm ${message.error ? 'text-destructive' : 'text-primary'}`}>
              {message.error ? <CircleAlert className="size-4 shrink-0" aria-hidden /> : <CircleCheck className="size-4 shrink-0" aria-hidden />}
              {message.text}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline">
              Save reminders
            </Button>
            <Button type="button" variant="ghost" onClick={test}>
              <BellRing /> Send test message
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
