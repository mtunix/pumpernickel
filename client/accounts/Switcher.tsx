// The account switcher (account.ts; server/auth/switch.ts): several people signed in on one device, one of them using
// the app. The header's button (the active person's initials, AUTH=accounts) opens "Who's using this?": the device's
// people (a lock for those with a PIN, the changes of theirs waiting on this device), tap to switch (their PIN first),
// sign someone else out (a warning when changes of theirs wait), Add person (the sign-in page, the active person
// staying signed in), Lock (for a person with a PIN: nobody uses the app until someone picks their name), and signing
// out the active person. With nobody active, the chooser (app/Root.tsx) shows the same list, and "Sign in someone
// else".
import { Suspense, useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { devicePeople, lock, type DevicePerson, type Me, signOutOther, startAdding, switchTo, waitingChangesOf } from './account.ts'
import { SignOutButton } from './SignOutButton.tsx'
import { useT } from '../i18n/index.ts'
import { HttpError } from '../offline/http.ts'
import { SignInPage } from '../app/pages.ts'
import { ErrorLine } from '../common/ErrorLine.tsx'
import { Field, Note, SignInFrame } from './signin/Frame.tsx'
import { useBusy } from '../common/use-busy.ts'

/** "Ann Lee" → "AL", "bea" → "B": the header button's letters. */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words
  return letters.map((word) => [...word][0]?.toUpperCase() ?? '').join('') || '?'
}

/** The header's button and its sheet (AUTH=accounts): see the top. */
export function SwitcherButton({ me }: { me: Me }) {
  const t = useT().account.switcher
  const [open, setOpen] = useState(false)
  const [people, setPeople] = useState<DevicePerson[]>()
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  async function load() {
    const answer = await devicePeople()
    setPeople(answer)
    setError(answer ? '' : t.offline)
  }

  useEffect(() => {
    if (open) void load()
  }, [open])

  const locked = () =>
    void run(async () => {
      try {
        await lock()
      } catch (e) {
        setError((e as Error).message)
      }
    })

  return (
    <>
      <Button variant="ghost" size="icon-lg" className="-mr-1 ml-auto rounded-full" aria-label={t.open(me.displayName)} onClick={() => setOpen(true)}>
        <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground" aria-hidden>
          {initials(me.displayName)}
        </span>
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-w-xl gap-0 pb-[env(safe-area-inset-bottom)] sm:rounded-t-xl">
          <SheetHeader>
            <SheetTitle>{t.title}</SheetTitle>
            <SheetDescription>{t.description}</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-3 px-4 pb-4">
            <ErrorLine error={error} />
            {people && <PeopleList people={people} onChanged={load} />}
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  try {
                    await startAdding()
                    setOpen(false)
                  } catch (e) {
                    setError((e as Error).message)
                  }
                })
              }
            >
              {t.add}
            </Button>
            {me.hasPin && (
              <div className="flex flex-col gap-1">
                <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={locked}>
                  <Lock aria-hidden /> {t.lock}
                </Button>
                <p className="text-sm text-muted-foreground">{t.lockHint}</p>
              </div>
            )}
            <div className="-mx-4 border-t">
              <SignOutButton label={t.signOutActive(me.displayName)} />
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}

/**
 * The device's people: tap one to switch (their PIN first, if they have one), sign out one who isn't using it.
 * onChanged: load the list again (someone signed out, or locked out after five wrong PINs).
 */
function PeopleList({ people, onChanged }: { people: DevicePerson[]; onChanged: () => unknown }) {
  const t = useT().account.switcher
  const [waiting, setWaiting] = useState<Record<string, number>>({})
  const [asking, setAsking] = useState<DevicePerson>() // whose PIN is asked
  const [pin, setPin] = useState('')
  const [pinError, setPinError] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [leaving, setLeaving] = useState<DevicePerson>() // whose sign-out is asked
  const [busy, run] = useBusy()

  useEffect(() => {
    let current = true
    void Promise.all(people.filter((person) => !person.active).map(async (person) => [person.id, await waitingChangesOf(person.id)] as const)).then(
      (counts) => current && setWaiting(Object.fromEntries(counts)),
    )
    return () => {
      current = false
    }
  }, [people])

  const go = (person: DevicePerson, given?: string) =>
    void run(async () => {
      setError('')
      setNote('')
      try {
        await switchTo(person.id, given)
      } catch (e) {
        const reason = e instanceof HttpError ? e.reason : undefined
        if (reason === 'pin') {
          setPinError((e as Error).message)
          setPin('')
          return
        }
        setAsking(undefined)
        setError((e as Error).message)
        if (reason === 'pin-locked' || reason === 'signed-out') {
          if (waiting[person.id]) setNote(t.keptWaiting(person.displayName))
          await onChanged()
        }
      }
    })

  const pick = (person: DevicePerson) => {
    if (person.active) return
    if (!person.hasPin) return go(person)
    setAsking(person)
    setPin('')
    setPinError('')
  }

  const signOut = () =>
    void run(async () => {
      const person = leaving!
      try {
        setError('')
        await signOutOther(person.id)
        setLeaving(undefined)
        await onChanged()
      } catch (e) {
        setLeaving(undefined)
        setError((e as Error).message)
      }
    })

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y rounded-lg border" aria-label={t.title}>
        {people.map((person) => (
          <li key={person.id} className="flex flex-col gap-2 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="flex flex-1 items-center gap-3 text-left outline-none focus-visible:underline disabled:cursor-default"
                aria-label={person.active ? undefined : t.switchTo(person.displayName)}
                disabled={busy || person.active}
                onClick={() => pick(person)}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold" aria-hidden>
                  {initials(person.displayName)}
                </span>
                <span className="flex flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-2 font-medium">
                    {person.displayName}
                    {person.hasPin && <Lock className="size-3.5 text-muted-foreground" aria-label={t.hasPin} role="img" />}
                    {person.active && <Badge variant="secondary">{t.now}</Badge>}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {person.username}
                    {!!waiting[person.id] && ` · ${t.waiting(waiting[person.id])}`}
                  </span>
                </span>
              </button>
              {!person.active && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={t.signOutNamed(person.displayName)}
                  disabled={busy}
                  onClick={() => setLeaving(person)}
                >
                  {t.signOut}
                </Button>
              )}
            </div>
            {asking?.id === person.id && (
              <form
                className="flex flex-col gap-2"
                aria-label={t.pinFor(person.displayName)}
                onSubmit={(event) => {
                  event.preventDefault()
                  go(person, pin)
                }}
              >
                <Field label={t.pinFor(person.displayName)}>
                  <Input
                    className="h-11"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    maxLength={6}
                    autoFocus
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    required
                  />
                </Field>
                <ErrorLine error={pinError} />
                <div className="flex gap-2">
                  <Button type="submit" className="h-10 flex-1" disabled={busy}>
                    {t.pinSubmit}
                  </Button>
                  <Button type="button" variant="outline" className="h-10" onClick={() => setAsking(undefined)}>
                    {t.cancel}
                  </Button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
      <ErrorLine error={error} />
      {note && <Note>{note}</Note>}
      <AlertDialog open={!!leaving} onOpenChange={(open) => !open && setLeaving(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{leaving && t.signOutTitle(leaving.displayName)}</AlertDialogTitle>
            <AlertDialogDescription>
              {leaving && (waiting[leaving.id] ? t.signOutWaiting(leaving.displayName, waiting[leaving.id]) : t.signOutText(leaving.displayName))}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.keep}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault()
                signOut()
              }}
            >
              {t.signOutConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/**
 * Nobody using the app on this device (app/Root.tsx): with people still signed in on it (locked, or the one using it
 * signed out), "Who's using this?" and their names; else, or without a connection, the sign-in page. previous, refused:
 * as SignInPage's. adding: locked by "Add person" (the active person has a PIN): the sign-in page, back to the names.
 */
export function SignedOutPage({ previous, refused, adding }: { previous?: Me; refused?: string; adding?: boolean }) {
  const all = useT().account
  const t = all.switcher
  const [people, setPeople] = useState<DevicePerson[] | null>() // undefined: asking; null: no answer
  const [other, setOther] = useState(adding ?? false) // (adding: locked by Add person, the sign-in page first)

  const load = async () => setPeople((await devicePeople()) ?? null)

  useEffect(() => {
    void load()
  }, [])

  if (people === undefined) return null
  if (other || !people?.length)
    return (
      <Suspense fallback={null}>
        <SignInPage previous={previous} refused={refused} back={people?.length ? { label: all.switcher.title, onClick: () => setOther(false) } : undefined} />
      </Suspense>
    )
  return (
    <SignInFrame title={t.title} description={t.description}>
      {/* (Signed out, not locked: a locked person is still on the list.) */}
      {previous && !people.some((person) => person.id === previous.id) && <Note>{all.signIn.ended(previous.displayName)}</Note>}
      <PeopleList people={people} onChanged={load} />
      <Button type="button" variant="outline" className="h-11" onClick={() => setOther(true)}>
        {t.someoneElse}
      </Button>
    </SignInFrame>
  )
}
