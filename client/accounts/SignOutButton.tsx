import { useState } from 'react'
import { LogOut } from 'lucide-react'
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
import { changesNotSent, signOut } from './account.ts'
import { useT } from '../i18n/index.ts'
import { ErrorLine } from '../common/ErrorLine.tsx'
import { useBusy } from '../common/use-busy.ts'

/**
 * More → Sign out: sends what is waiting first, if it can, then asks; with changes still not sent it says they are lost
 * (signing out deletes the person's data on this device: account.ts). Needs a connection.
 */
export function SignOutButton({ label }: { label?: string } = {}) {
  const t = useT().account.signOut
  const [waiting, setWaiting] = useState<number>()
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  const ask = () =>
    run(async () => {
      setError('')
      setWaiting(await changesNotSent())
    })

  const confirm = () =>
    run(async () => {
      try {
        await signOut()
      } catch (e) {
        setWaiting(undefined)
        setError((e as Error).message)
      }
    })

  return (
    <>
      <button
        type="button"
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left font-medium text-destructive outline-none focus-visible:bg-muted"
        disabled={busy}
        onClick={() => void ask()}
      >
        <LogOut className="size-5" aria-hidden />
        {label ?? t.button}
      </button>
      {error && (
        <div className="px-4 pb-3.5">
          <ErrorLine error={error} />
        </div>
      )}
      <AlertDialog open={waiting !== undefined} onOpenChange={(open) => !open && setWaiting(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.title}</AlertDialogTitle>
            <AlertDialogDescription>{waiting ? t.waiting(waiting) : t.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.keep}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault() // closed once signed out (or with the error)
                void confirm()
              }}
            >
              {waiting ? t.confirmAnyway : t.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
