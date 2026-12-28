// The pieces of the pages outside the app (signing in, the admin's setup link, a sign-in link): a frame with the app's
// name and one card, a labelled field, the two names, a new password twice, the note line.
import { Info } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useT } from '../../i18n/index.ts'
import { fileUrl } from '../../common/base.ts'

/** The page: the app's icon and name above one card with a title. */
export function SignInFrame(props: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-svh bg-muted">
      <main className="mx-auto flex w-full max-w-sm flex-col gap-6 px-4 pt-[calc(3rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-center gap-2">
          <img src={fileUrl('icons/icon.svg')} alt="" className="size-10" />
          <span className="font-heading text-xl font-semibold">Pumpernickel</span>
        </div>
        <Card role="region" aria-label={props.title}>
          <CardHeader>
            <h1 className="font-heading text-lg font-semibold">{props.title}</h1>
            {props.description && <CardDescription>{props.description}</CardDescription>}
          </CardHeader>
          <CardContent className="flex flex-col gap-4">{props.children}</CardContent>
        </Card>
      </main>
    </div>
  )
}

/** A field with its label above (and a line under it). */
export function Field(props: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="flex flex-col gap-1">
        <span className="font-medium">{props.label}</span>
        {props.children}
      </label>
      {props.hint && <span className="text-xs text-muted-foreground">{props.hint}</span>}
    </div>
  )
}

/** Something to know before going on (e.g. the server isn't set up yet). */
export function Note({ children }: { children: React.ReactNode }) {
  return (
    <Alert role="note">
      <Info />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

/** A new password, twice (the caller checks they are the same; the server, its length). */
export function NewPasswordFields(props: { value: { next: string; again: string }; onChange: (value: { next: string; again: string }) => void }) {
  const t = useT().account
  return (
    <>
      <Field label={t.newPassword} hint={t.passwordHint}>
        <Input
          className="h-11"
          type="password"
          autoComplete="new-password"
          value={props.value.next}
          onChange={(e) => props.onChange({ ...props.value, next: e.target.value })}
          required
        />
      </Field>
      <Field label={t.newPasswordAgain}>
        <Input
          className="h-11"
          type="password"
          autoComplete="new-password"
          value={props.value.again}
          onChange={(e) => props.onChange({ ...props.value, again: e.target.value })}
          required
        />
      </Field>
    </>
  )
}

/** What a person signs in with, and what the app calls them. */
export type Names = { username: string; displayName: string }

/** The two names of a new account. */
export function NameFields(props: { value: Names; onChange: (value: Names) => void }) {
  const t = useT().account
  return (
    <>
      <Field label={t.signIn.username} hint={t.setup.usernameHint}>
        <Input
          className="h-11"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={props.value.username}
          onChange={(e) => props.onChange({ ...props.value, username: e.target.value })}
          required
        />
      </Field>
      <Field label={t.setup.displayName} hint={t.setup.displayNameHint}>
        <Input
          className="h-11"
          autoComplete="name"
          value={props.value.displayName}
          onChange={(e) => props.onChange({ ...props.value, displayName: e.target.value })}
          required
        />
      </Field>
    </>
  )
}
