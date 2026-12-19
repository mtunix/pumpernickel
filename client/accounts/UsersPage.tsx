import { useEffect, useState } from 'react'
import { CircleCheck, Copy } from 'lucide-react'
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
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { authConfig, useMe, type AuthConfig } from './account.ts'
import { api } from '../common/api.ts'
import { formatMomentDate } from '../common/dates.ts'
import { type Messages, useT } from '../i18n/index.ts'
import { HttpError } from '../offline/http.ts'
import { ErrorLine, Field, Note } from './signin/Frame.tsx'
import { useOidcMessage, useOidcResult } from './signin/oidc-result.ts'
import { SignInAgain } from './signin/SignInAgain.tsx'
import { useBusy } from '../common/use-busy.ts'

// More → Users, an admin's (server/auth/people.ts): invite someone, the open invites, the people with their role and
// state, and what an admin does with an account: make admin or member, a reset link, disable, delete (30 days to
// undo). Never anyone's data: the server answers accounts only.

type Role = 'admin' | 'member'

/** A person as GET /api/admin/users answers. */
export type Person = {
  id: string
  username: string
  displayName: string
  role: Role
  createdAt: string
  lastSignInAt: string | null
  disabledAt: string | null
  deleteAfter: string | null
  you: boolean
}

/** An open invite as GET /api/admin/invites answers. */
type Invite = { id: string; role: Role; note: string | null; createdAt: string; expiresAt: string; createdBy: string | null }

/** A change of an account: the route after /api/admin/users/:id/ and its body. */
type Change = { action: 'makeAdmin' | 'makeMember' | 'disable' | 'enable' | 'delete' | 'restore'; person: Person }

const date = (iso: string) => formatMomentDate(iso, 'short')

/** A link as the server answers it (PUBLIC_URL's, or a path on this server): whole, to copy. */
const wholeLink = (link: string) => new URL(link, window.location.origin).href

export function UsersPage() {
  const [people, setPeople] = useState<Person[]>()
  const [invites, setInvites] = useState<Invite[]>()
  const [error, setError] = useState('')
  const [config, setConfig] = useState<AuthConfig>()
  // AUTH=header: the proxy lets people in and AUTH_ADMINS says who is an admin: no invites, roles or reset links here.
  const proxy = useMe()?.auth === 'header'
  const oidcMessage = useOidcMessage(useOidcResult()) // (back from signing in again with the provider: what went wrong)

  async function load() {
    try {
      const [loadedPeople, loadedInvites] = await Promise.all([api.get<Person[]>('/api/admin/users'), proxy ? [] : api.get<Invite[]>('/api/admin/invites')])
      setPeople(loadedPeople)
      setInvites(loadedInvites)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  useEffect(() => {
    void load()
    if (!proxy) void authConfig().then(setConfig)
  }, [])

  return (
    <div className="flex flex-col gap-4">
      <ErrorLine error={oidcMessage} />
      {!proxy && <InviteCard config={config} onMade={() => void load()} />}
      {!proxy && invites && <InvitesCard invites={invites} onChanged={() => void load()} />}
      <PeopleCard people={people} proxy={proxy} config={config} onChanged={() => void load()} />
      <ErrorLine error={error} />
    </div>
  )
}

/**
 * A link lets someone in (server/auth/people.ts): more than 15 minutes after signing in, the server asks the admin's
 * password where it is a way in, else a sign-in again (403 reauth). asked: what it asked; handled(error): whether the
 * error was that (then the field or "sign in again" shows instead of it; a wrong password stays an error).
 */
function useProof() {
  const me = useMe()
  const [asked, setAsked] = useState<'password' | 'signin'>()
  const [password, setPassword] = useState('')
  return {
    asked,
    password,
    setPassword,
    setAsked,
    body: () => (asked === 'password' && password ? { password } : {}),
    handled(error: unknown) {
      if (!(error instanceof HttpError) || error.status !== 403) return false
      if (error.reason === 'reauth') return (setAsked('signin'), true)
      if (me?.hasPassword && !(asked === 'password' && password)) return (setAsked('password'), true) // (none sent: asked)
      return false
    },
    done() {
      setAsked(undefined)
      setPassword('')
    },
  }
}

/** What useProof asked: the password field, or signing in again. */
function ProofFields({ proof, config, onError }: { proof: ReturnType<typeof useProof>; config: AuthConfig | undefined; onError: (error: string) => void }) {
  const t = useT().people.proof
  if (proof.asked === 'password')
    return (
      <Field label={t.password} hint={t.passwordHint}>
        <Input
          className="h-11"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={proof.password}
          onChange={(e) => proof.setPassword(e.target.value)}
        />
      </Field>
    )
  if (proof.asked === 'signin') return <SignInAgain config={config} text={t.signInAgain} onError={onError} onSignedIn={() => proof.setAsked(undefined)} />
  return null
}

/** A link just made, shown once: to copy, with what it does. */
function MadeLink({ link, text, onDone }: { link: string; text: string; onDone: () => void }) {
  const t = useT().people.link
  const [copied, setCopied] = useState(false)
  const whole = wholeLink(link)
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/50 p-3">
      <Field label={t.label}>
        <Input className="h-11 font-mono text-xs" readOnly value={whole} onFocus={(e) => e.target.select()} />
      </Field>
      <Note>{text}</Note>
      <div className="flex flex-wrap items-center gap-2">
        {navigator.clipboard && (
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              void navigator.clipboard.writeText(whole).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            <Copy /> {t.copy}
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={onDone}>
          {t.done}
        </Button>
        {copied && (
          <span role="status" className="flex items-center gap-1.5 text-sm text-success">
            <CircleCheck className="size-4" aria-hidden /> {t.copied}
          </span>
        )}
      </div>
    </div>
  )
}

/** A role to pick: a row each, as the setup's choices. */
function RoleChoice({ value, onChange }: { value: Role; onChange: (role: Role) => void }) {
  const t = useT().people.invite
  return (
    <div role="radiogroup" aria-label={t.role} className="flex flex-col gap-2 text-sm">
      <span className="font-medium">{t.role}</span>
      {(['member', 'admin'] as const).map((role) => (
        <button
          key={role}
          type="button"
          role="radio"
          aria-checked={value === role}
          className={cn(
            'flex min-h-12 w-full flex-col items-start rounded-lg border bg-background px-3 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
            value === role && 'border-primary ring-1 ring-primary',
          )}
          onClick={() => onChange(role)}
        >
          <span className="font-medium">{t[role]}</span>
          <span className="text-muted-foreground">{t[`${role}Hint`]}</span>
        </button>
      ))}
    </div>
  )
}

/** Invite someone: a role, a note for whom; the link once. */
function InviteCard({ config, onMade }: { config: AuthConfig | undefined; onMade: () => void }) {
  const all = useT().people
  const t = all.invite
  const [role, setRole] = useState<Role>('member')
  const [note, setNote] = useState('')
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const proof = useProof()
  const [busy, run] = useBusy()

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    void run(async () => {
      try {
        setError('')
        const made = await api.post<{ link: string }>('/api/admin/invites', { role, note, ...proof.body() })
        proof.done()
        setLink(made.link)
        setNote('')
        setRole('member')
        onMade()
      } catch (e) {
        if (!proof.handled(e)) setError((e as Error).message)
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
        {link ? (
          <MadeLink link={link} text={all.link.inviteOnce} onDone={() => setLink('')} />
        ) : (
          <form className="flex flex-col gap-3" aria-label={t.title} onSubmit={submit}>
            <RoleChoice value={role} onChange={setRole} />
            <Field label={t.note} hint={t.noteHint}>
              <Input className="h-11" maxLength={100} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <ProofFields proof={proof} config={config} onError={setError} />
            <ErrorLine error={error} />
            <Button type="submit" className="self-start" disabled={busy}>
              {t.submit}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  )
}

/** The invites not used, withdrawn or expired yet; each can be withdrawn. */
function InvitesCard({ invites, onChanged }: { invites: Invite[]; onChanged: () => void }) {
  const all = useT().people
  const t = all.invites
  const [error, setError] = useState('')

  async function withdraw(id: string) {
    try {
      setError('')
      await api.delete(`/api/admin/invites/${id}`)
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {invites.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.none}</p>
        ) : (
          <ul className="flex flex-col divide-y" aria-label={t.title}>
            {invites.map((invite) => {
              const role = all.invite[invite.role]
              const name = invite.note ?? role
              return (
                <li key={invite.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="flex flex-1 flex-col">
                    <span className="font-medium">{name}</span>
                    <span className="text-sm text-muted-foreground">{t.line(invite.note ? role : null, date(invite.expiresAt), invite.createdBy)}</span>
                  </span>
                  <Button variant="outline" size="sm" aria-label={t.withdrawNamed(name)} onClick={() => void withdraw(invite.id)}>
                    {t.withdraw}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
        <ErrorLine error={error} />
      </CardContent>
    </Card>
  )
}

/** The people, and what an admin does with each account. */
function PeopleCard({ people, proxy, config, onChanged }: { people?: Person[]; proxy: boolean; config: AuthConfig | undefined; onChanged: () => void }) {
  const all = useT().people
  const t = all.list
  const [asking, setAsking] = useState<Change>()
  const [reset, setReset] = useState<{ person: Person; link: string }>()
  const [error, setError] = useState<{ id: string; text: string }>()
  const proof = useProof()
  const [proofFor, setProofFor] = useState<Person>() // whose reset link asked it
  const [busy, run] = useBusy()

  /** Runs a change (asked first where it matters: the dialog below) and loads the list again. */
  const change = ({ action, person }: Change) =>
    run(async () => {
      try {
        setError(undefined)
        const path = `/api/admin/users/${person.id}`
        if (action === 'makeAdmin' || action === 'makeMember') await api.put(`${path}/role`, { role: action === 'makeAdmin' ? 'admin' : 'member' })
        else await api.post(`${path}/${action}`, {})
        setAsking(undefined)
        onChanged()
      } catch (e) {
        setAsking(undefined)
        setError({ id: person.id, text: (e as Error).message })
      }
    })

  const resetLink = (person: Person) =>
    run(async () => {
      try {
        setError(undefined)
        const made = await api.post<{ link: string }>(`/api/admin/users/${person.id}/reset-link`, proof.body())
        proof.done()
        setProofFor(undefined)
        setReset({ person, link: made.link })
      } catch (e) {
        if (!proof.handled(e)) return setError({ id: person.id, text: (e as Error).message })
        setProofFor(person)
      }
    })

  /** The actions of a person, by their state; one's own: only the role (one's own account is deleted under Account). */
  function actionsOf(person: Person): { label: string; run: () => void }[] {
    const a = all.actions
    const ask = (action: Change['action']) => () => setAsking({ action, person })
    // (AUTH=header: no role and no reset link: AUTH_ADMINS and the proxy decide those.)
    const role = proxy ? [] : [person.role === 'admin' ? { label: a.makeMember, run: ask('makeMember') } : { label: a.makeAdmin, run: ask('makeAdmin') }]
    const reset = proxy ? [] : [{ label: a.resetLink, run: () => void resetLink(person) }]
    if (person.you) return role
    if (person.deleteAfter) return [{ label: a.restore, run: () => void change({ action: 'restore', person }) }]
    if (person.disabledAt) return [{ label: a.enable, run: () => void change({ action: 'enable', person }) }, ...role, { label: a.delete, run: ask('delete') }]
    return [...role, ...reset, { label: a.disable, run: ask('disable') }, { label: a.delete, run: ask('delete') }]
  }

  const question = asking && questionOf(all, asking)

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent>
        {people && (
          <ul className="flex flex-col divide-y" aria-label={t.title}>
            {people.map((person) => (
              <li key={person.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0" aria-label={person.displayName}>
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {person.displayName} <span className="font-normal text-muted-foreground">({person.username})</span>
                  {person.you && <Badge variant="secondary">{t.you}</Badge>}
                  {person.role === 'admin' && <Badge variant="secondary">{t.admin}</Badge>}
                  {person.deleteAfter ? <Badge variant="destructive">{t.deleted}</Badge> : person.disabledAt && <Badge variant="outline">{t.disabled}</Badge>}
                </span>
                <span className="text-sm text-muted-foreground">{t.since(date(person.createdAt), person.lastSignInAt && date(person.lastSignInAt))}</span>
                {person.deleteAfter && <span className="text-sm text-muted-foreground">{t.removedOn(date(person.deleteAfter))}</span>}
                <div role="group" aria-label={t.actionsOf(person.displayName)} className="flex flex-wrap gap-2">
                  {actionsOf(person).map((action) => (
                    <Button key={action.label} variant="outline" size="sm" disabled={busy} onClick={action.run}>
                      {action.label}
                    </Button>
                  ))}
                </div>
                {reset?.person.id === person.id && (
                  <MadeLink link={reset.link} text={all.link.resetOnce(person.displayName)} onDone={() => setReset(undefined)} />
                )}
                {proofFor?.id === person.id && proof.asked && (
                  <div className="flex flex-col gap-2">
                    <ProofFields proof={proof} config={config} onError={(text) => setError({ id: person.id, text })} />
                    {proof.asked === 'password' && (
                      <Button type="button" variant="outline" size="sm" className="self-start" disabled={busy} onClick={() => void resetLink(person)}>
                        {all.proof.submit}
                      </Button>
                    )}
                  </div>
                )}
                {error?.id === person.id && <ErrorLine error={error.text} />}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <AlertDialog open={!!asking} onOpenChange={(open) => !open && setAsking(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{question?.title}</AlertDialogTitle>
            <AlertDialogDescription>{question?.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{all.confirm.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant={asking?.action === 'delete' || asking?.action === 'disable' ? 'destructive' : 'default'}
              disabled={busy}
              onClick={(event) => {
                event.preventDefault() // closed once done (or with the error, under the person)
                if (asking) void change(asking)
              }}
            >
              {question?.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

/** The question before a change: its title, what it does, and the button that does it. */
function questionOf(all: Messages['people'], { action, person }: Change) {
  const [t, a] = [all.confirm, all.actions]
  const name = person.displayName
  if (action === 'makeAdmin') return { title: t.makeAdmin(name), text: t.makeAdminText, confirm: a.makeAdmin }
  if (action === 'makeMember')
    return person.you
      ? { title: t.makeMemberSelf, text: t.makeMemberSelfText, confirm: a.makeMember }
      : { title: t.makeMember(name), text: t.makeMemberText, confirm: a.makeMember }
  if (action === 'disable') return { title: t.disable(name), text: t.disableText, confirm: a.disable }
  return { title: t.delete(name), text: t.deleteText, confirm: a.delete }
}
