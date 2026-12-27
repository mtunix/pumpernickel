// More → Account's name to show (AccountPage.tsx).
import { useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { meChanged, useMe, type Me } from './account.ts'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import { Field } from './signin/Frame.tsx'
import { useBusy } from '../common/use-busy.ts'
import { ErrorLine } from '../common/ErrorLine.tsx'

/** The name the app shows (PUT /api/me): shown at once everywhere (account.ts meChanged). */
export function NameCard() {
  const t = useT().account.name
  const me = useMe()
  const [name, setName] = useState(me?.displayName ?? '')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, run] = useBusy()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    setDone(false)
    void run(async () => {
      try {
        setError('')
        const changed = await api.put<Me>('/api/me', { displayName: name })
        meChanged(changed)
        setName(changed.displayName)
        setDone(true)
      } catch (e) {
        setError((e as Error).message)
      }
    })
  }

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" aria-label={t.title} onSubmit={submit}>
          <Field label={t.label}>
            <Input className="h-11" autoComplete="name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <ErrorLine error={error} />
          {done && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-success">
              <CircleCheck className="size-4" aria-hidden /> {t.saved}
            </p>
          )}
          <Button type="submit" variant="outline" className="self-start" disabled={busy}>
            {t.submit}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
