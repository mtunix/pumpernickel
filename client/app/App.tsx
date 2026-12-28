import { Suspense, useEffect } from 'react'
import { ChartLine, ChevronLeft, Dumbbell, Ellipsis, House } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useMe } from '../accounts/account.ts'
import { loadSettings } from './app-settings.ts'
import { useT } from '../i18n/index.ts'
import { LostChanges } from './LostChanges.tsx'
import { MorePage } from './MorePage.tsx'
import {
  AboutPage,
  AccountPage,
  DataPage,
  ExercisesPage,
  FoodsPage,
  HistoryPage,
  PlanPage,
  ProfilePage,
  SettingsPage,
  SkillsPage,
  SupplementsPage,
  TrainingPage,
  UsersPage,
  WelcomePage,
} from './pages.ts'
import { setupNeeded } from '../setup/setup-check.ts'
import { currentPath, navigate, navigateUp, type MorePageName, type Route, type Tab, useRoute } from './router.ts'
import { SwitcherButton } from '../accounts/Switcher.tsx'
import { SyncStatus } from './SyncStatus.tsx'
import { TodayOverview } from '../today/TodayOverview.tsx'
import { useToday } from './today.ts'
import { fileUrl } from '../common/base.ts'
import { standalone } from '../common/standalone.ts'

const tabs = [
  { name: 'today', icon: House },
  { name: 'training', icon: Dumbbell },
  { name: 'history', icon: ChartLine },
  { name: 'more', icon: Ellipsis },
] as const

export function App() {
  // The open page is in the URL (router.ts), so a reload shows it again.
  const route = useRoute()
  const t = useT() // a change of language renders the whole app again
  const { tab, page: routePage } = route
  const me = useMe()
  // More → Account only with sign-in (AUTH=accounts or header), More → Users only for an admin then; else their address
  // shows More.
  const accounts = me?.auth === 'accounts' || me?.auth === 'header'
  const morePage = (routePage === 'account' && !accounts) || (routePage === 'users' && !(accounts && me?.role === 'admin')) ? undefined : routePage
  const { today, opened } = useToday(route)

  // Once per start: a new install opens the setup. Offline or without an answer the app opens as usual. The units and
  // the language are asked for again too (changed on another phone); until then, and offline, the last known apply.
  useEffect(() => {
    loadSettings()
    setupNeeded().then((needed) => {
      if (needed && currentPath() !== '/welcome') navigate({ tab: 'welcome' }, { replace: true })
    })
  }, [])

  if (tab === 'welcome')
    return (
      <Suspense fallback={null}>
        <WelcomePage today={today} />
      </Suspense>
    )
  const title = tab === 'more' && morePage ? t.app.morePages[morePage] : t.app.tabs[tab]

  function open(next: Tab, page?: MorePageName) {
    navigate({ tab: next, page })
    window.scrollTo?.({ top: 0 })
  }

  /** The same page with something else shown (another day, another tab): no new history entry. */
  const change = (next: Partial<Route>) => navigate({ ...route, ...next }, { replace: true })
  const changeDate = (date: string) => change({ date: date === today ? undefined : date })

  // Only the open page is mounted, so each page loads fresh when opened. Today and More are in the first chunk, the
  // others are loaded when first opened (pages.ts): until then the header and the bottom bar stay, the page is empty.
  return (
    <div className="min-h-svh bg-muted">
      <header className="sticky top-0 z-10 border-b bg-background/80 pt-[env(safe-area-inset-top)] backdrop-blur-lg">
        <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-3">
          {tab === 'more' && morePage ? (
            <Button
              variant="ghost"
              size="icon"
              className="-ml-2"
              aria-label={t.app.back}
              onClick={() => navigateUp({ tab: 'more', page: route.skill ? 'skills' : undefined })}
            >
              <ChevronLeft />
            </Button>
          ) : (
            <img src={fileUrl('icons/icon.svg')} alt="" className="size-8 shrink-0" />
          )}
          <h1 className="font-semibold">{title}</h1>
          {me?.auth === 'accounts' && <SwitcherButton me={me} />}
        </div>
      </header>
      <SyncStatus />
      <main className="mx-auto w-full max-w-xl px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))]">
        <Suspense fallback={null}>
          {tab === 'today' && (
            <TodayOverview
              today={today}
              date={route.date ?? today}
              onDateChange={changeDate}
              addFood={route.addFood}
              onAddOpened={() => change({ addFood: undefined })}
              onOpenProfile={() => open('more', 'profile')}
              onOpenSupplements={() => open('more', 'supplements')}
              onOpenTraining={() => open('training')}
            />
          )}
          {tab === 'training' && <TrainingPage key={opened} today={today} opened={opened} date={route.date ?? today} onDateChange={changeDate} />}
          {tab === 'history' && <HistoryPage today={today} />}
          {tab === 'more' && !morePage && <MorePage onOpen={(page) => open('more', page)} />}
          {tab === 'more' && morePage === 'plan' && <PlanPage />}
          {tab === 'more' && morePage === 'skills' && <SkillsPage skill={route.skill} today={today} />}
          {tab === 'more' && morePage === 'exercises' && (
            <ExercisesPage
              tab={route.exercisesTab ?? 'exercises'}
              onTabChange={(exercisesTab) => change({ exercisesTab, addGym: undefined })}
              addGym={route.addGym}
            />
          )}
          {tab === 'more' && morePage === 'foods' && <FoodsPage tab={route.foodsTab ?? 'foods'} onTabChange={(foodsTab) => change({ foodsTab })} />}
          {tab === 'more' && morePage === 'profile' && <ProfilePage today={today} />}
          {tab === 'more' && morePage === 'supplements' && <SupplementsPage />}
          {tab === 'more' && morePage === 'data' && <DataPage />}
          {tab === 'more' && morePage === 'settings' && <SettingsPage />}
          {tab === 'more' && morePage === 'about' && <AboutPage />}
          {tab === 'more' && morePage === 'account' && <AccountPage />}
          {tab === 'more' && morePage === 'users' && <UsersPage />}
        </Suspense>
      </main>
      {standalone && <LostChanges />}
      <nav
        aria-label={t.app.mainNav}
        className="main-nav fixed inset-x-0 bottom-0 z-10 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg"
      >
        <div className="mx-auto grid max-w-xl grid-cols-4">
          {tabs.map(({ name, icon: Icon }) => (
            <button
              key={name}
              type="button"
              aria-current={tab === name ? 'page' : undefined}
              onClick={() => open(name)}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground outline-none focus-visible:bg-muted',
                tab === name && 'text-primary',
              )}
            >
              <Icon className="size-5" aria-hidden />
              {t.app.tabs[name]}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}
