// More → Account's PIN for the account switcher (AccountPage.tsx).
import { useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { meChanged, useMe } from './account.ts'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import { Field } from './signin/Frame.tsx'
import { useBusy } from '../common/use-busy.ts'
import { ErrorLine } from '../common/ErrorLine.tsx'

/**
 * The PIN for switching to the person on a shared device (the account switcher: Switcher.tsx; server/auth/switch.ts):
 * set or changed (twice, 4 to 6 digits), removed; what it protects, and what not.
 */
export function PinCard() {
  const t = useT().account.pin
  const me = useMe()
  const [pin, setPin] = useState({ next: '', again: '' })
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [busy, run] = useBusy()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    setDone('')
    setError('')
    if (!/^[0-9]{4,6}$/.test(pin.next)) return setError(t.format)
    if (pin.next !== pin.again) return setError(t.differ)
    void run(async () => {
      try {
        await api.put('/api/me/pin', { pin: pin.next })
        if (me) meChanged({ ...me, hasPin: true })
        setPin({ next: '', again: '' })
        setDone(t.saved)
      } catch (e) {
        setError((e as Error).message)
      }
    })
  }

  const remove = () =>
    void run(async () => {
      try {
        setDone('')
        setError('')
        await api.delete('/api/me/pin')
        if (me) meChanged({ ...me, hasPin: false })
        setDone(t.removed)
      } catch (e) {
        setError((e as Error).message)
      }
    })

  const field = (key: 'next' | 'again', label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <Input
        className="h-11"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        maxLength={6}
        value={pin[key]}
        onChange={(e) => setPin({ ...pin, [key]: e.target.value })}
        required
      />
    </Field>
  )

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
        <CardDescription>{t.limits}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {me?.hasPin && <p className="text-sm">{t.on}</p>}
        <form className="flex flex-col gap-3" aria-label={me?.hasPin ? t.change : t.set} onSubmit={submit} noValidate>
          {field('next', t.pin, t.hint)}
          {field('again', t.again)}
          <ErrorLine error={error} />
          {done && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-success">
              <CircleCheck className="size-4" aria-hidden /> {done}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              {me?.hasPin ? t.change : t.set}
            </Button>
            {me?.hasPin && (
              <Button type="button" variant="outline" disabled={busy} onClick={remove}>
                {t.remove}
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
