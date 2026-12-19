// More → Account's last card, deleting the account (AccountPage.tsx). Also ErrorLine, the error line every card shows.
import { useState } from 'react'
import { CircleAlert } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { deleteAccount, useMe } from './account.ts'
import { useT } from '../i18n/index.ts'
import { Field } from './signin/Frame.tsx'
import { useBusy } from '../common/use-busy.ts'

/**
 * Deleting one's own account (account.ts deleteAccount): the password, then asked once more; then signed out here
 * with the data on this device deleted, the sign-in page. The server's refusal (wrong password, the last admin) shows.
 */
export function DeleteCard() {
  const t = useT().account.delete
  const me = useMe()
  // The password, if it is a way in for them (not with AUTH=header or PASSWORD_LOGIN=false, nor for someone without one:
  // the server doesn't ask then).
  const asksPassword = !!me?.hasPassword
  const [password, setPassword] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  const confirm = () =>
    run(async () => {
      try {
        setError('')
        await deleteAccount(password)
      } catch (e) {
        setAsking(false)
        setError((e as Error).message)
      }
    })

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-3"
          aria-label={t.title}
          onSubmit={(event) => {
            event.preventDefault()
            setError('')
            setAsking(true)
          }}
        >
          {asksPassword && (
            <Field label={t.password} hint={t.passwordHint}>
              <Input className="h-11" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          )}
          <ErrorLine error={error} />
          <Button type="submit" variant="destructive" className="self-start" disabled={busy}>
            {t.button}
          </Button>
        </form>
      </CardContent>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.confirmText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.keep}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault() // closed by the sign-in page (or with the error)
                void confirm()
              }}
            >
              {t.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

export function ErrorLine({ error }: { error: string }) {
  if (!error) return null
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  )
}
