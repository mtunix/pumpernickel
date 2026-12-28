import { Apple, CalendarDays, ChevronRight, CircleUserRound, HardDriveDownload, Info, ListChecks, Pill, Route, Settings, UserRound, Users } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { useMe } from '../accounts/account.ts'
import { SignOutButton } from '../accounts/SignOutButton.tsx'
import { standalone } from '../common/standalone.ts'
import { useT } from '../i18n/index.ts'
import type { MorePageName } from './router.ts'

// The pages behind "More" (titles and descriptions: t.app.morePages, t.app.moreDescriptions). With sign-in
// (AUTH=accounts, or header: by the proxy in front) the person signed in is on top (their Account page), for an admin
// Users last, and "Sign out" at the bottom (with AUTH=header a line: the proxy signs people out).
type Entry = { page: Exclude<MorePageName, 'account'>; icon: typeof ListChecks }
const groups: { name: 'training' | 'body' | 'app'; entries: Entry[] }[] = [
  {
    name: 'training',
    entries: [
      { page: 'plan', icon: CalendarDays },
      { page: 'skills', icon: Route },
      { page: 'exercises', icon: ListChecks },
    ],
  },
  {
    name: 'body',
    entries: [
      { page: 'foods', icon: Apple },
      { page: 'profile', icon: UserRound },
      { page: 'supplements', icon: Pill },
    ],
  },
  {
    name: 'app',
    entries: [
      { page: 'data', icon: HardDriveDownload },
      { page: 'settings', icon: Settings },
      { page: 'about', icon: Info },
      { page: 'users', icon: Users },
    ],
  },
]

export function MorePage({ onOpen }: { onOpen: (page: MorePageName) => void }) {
  const t = useT()
  const me = useMe()
  // Signed in: on the app's page (accounts) or by the proxy in front (header).
  const accounts = me?.auth === 'accounts' || me?.auth === 'header'
  const admin = accounts && me.role === 'admin'
  const descriptionOf = (page: Entry['page']) => {
    if (page === 'users' && me?.auth === 'header') return t.app.moreByProxy.users
    if (standalone && (page === 'data' || page === 'settings')) return t.app.moreOnDevice[page]
    return t.app.moreDescriptions[page]
  }
  return (
    <div className="flex flex-col gap-4">
      {accounts && (
        <Card className="gap-0 py-0">
          <button
            type="button"
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left outline-none focus-visible:bg-muted"
            onClick={() => onOpen('account')}
          >
            <CircleUserRound className="size-8 text-primary" aria-hidden />
            <span className="flex flex-1 flex-col">
              <span className="text-sm text-muted-foreground">{t.account.more.signedInAs}</span>
              <span className="font-medium">
                {me.displayName}{' '}
                <span className="font-normal text-muted-foreground">
                  ({me.username}
                  {me.role === 'admin' ? ` · ${t.account.more.admin}` : ''})
                </span>
              </span>
              <span className="text-sm text-muted-foreground">{(me.auth === 'header' ? t.app.moreByProxy : t.app.moreDescriptions).account}</span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
          </button>
        </Card>
      )}
      {groups.map(({ name, entries }) => (
        <section key={name} aria-labelledby={`more-${name}`} className="flex flex-col gap-1.5">
          <h2 id={`more-${name}`} className="px-1 text-sm font-medium text-muted-foreground">
            {t.app.moreGroups[name]}
          </h2>
          <Card className="gap-0 py-0">
            <ul className="divide-y">
              {entries
                .filter(({ page }) => page !== 'users' || admin)
                .map(({ page, icon: Icon }) => (
                  <li key={page}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none focus-visible:bg-muted"
                      onClick={() => onOpen(page)}
                    >
                      <Icon className="size-5 text-primary" aria-hidden />
                      <span className="flex flex-1 flex-col">
                        <span className="font-medium">{t.app.morePages[page]}</span>
                        <span className="text-sm text-muted-foreground">{descriptionOf(page)}</span>
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                ))}
            </ul>
          </Card>
        </section>
      ))}
      {me?.auth === 'accounts' && (
        <Card className="gap-0 py-0">
          <SignOutButton />
        </Card>
      )}
      {me?.auth === 'header' && <p className="px-1 text-sm text-muted-foreground">{t.account.header.signedIn}</p>}
    </div>
  )
}
