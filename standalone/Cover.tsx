// What is over the app, or in its place, while its data can't be had (tabs.ts): a sign while it is being opened at the
// start, why it can't be, that another tab has it and is asleep, or that this page is out of date.
import { useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { SignInFrame } from '../client/accounts/signin/Frame.tsx'
import { fileUrl } from '../client/common/base.ts'
import type { Backups } from '../client/data/backup.ts'
import { useT } from '../client/i18n/index.ts'
import type { StartProblem } from './open.ts'
import type { TabState } from './tabs.ts'
import { WayOut } from './WayOut.tsx'

type Props = {
  /** The state of tabs.ts, and how to hear of the next one. */
  state: () => TabState
  subscribe: (listener: () => void) => () => void
  /** The first start on this device, which takes longer. */
  first: boolean
  onAgain?: () => void
  /** Loads the newest version of the app. */
  onReload: () => void
  /** The way to a restore when the database doesn't open (rescue.ts). */
  rescue: () => Promise<Backups>
}

export function Cover({ state: read, subscribe, first, onAgain = () => location.reload(), onReload, rescue }: Props) {
  const state = useSyncExternalStore(subscribe, read)
  const [opened, setOpened] = useState(false)
  if (state.at === 'ready' && !opened) setOpened(true)
  // (Later starts, when the database comes over from another tab, take a second: the app stays as it is.)
  if (state.at === 'ready' || (state.at === 'starting' && opened)) return null
  if (state.at === 'starting') return <Starting step={state.step} first={first} />
  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto">
      {state.at === 'silent' && <Silent />}
      {state.at === 'outdated' && <Outdated onReload={onReload} />}
      {state.at === 'cannotStart' &&
        (state.problem === 'newer' ? <Outdated onReload={onReload} /> : <CannotStart problem={state.problem} onAgain={onAgain} rescue={rescue} />)}
    </div>
  )
}

/** How much of the start is behind it at each step: the first takes longest (SQLite is fetched). */
const progress = { loading: 15, opening: 60, updating: 80 }

/** While the data is being opened. What it says is shown after a moment: most starts are over by then. */
function Starting({ step = 'loading', first }: { step?: keyof typeof progress; first: boolean }) {
  const t = useT().standalone.starting
  const bar = <div className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out" style={{ width: `${progress[step]}%` }} />
  const late = 'animate-in fade-in fill-mode-both delay-500 duration-500'
  return (
    <>
      {/* The app's icon, as the page has it before any of its code runs (index.html): under the app, which shows its frame
          at once unless this is the first start. */}
      <div className="fixed inset-0 -z-10 grid place-items-center bg-muted">
        <img src={fileUrl('icons/icon.svg')} alt="" className="size-20" />
        {first && (
          <div className={cn('absolute top-[calc(50%+4rem)] flex w-64 flex-col items-center gap-3', late)}>
            <div aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-primary/15">
              {bar}
            </div>
            <p role="status" className="text-center text-sm text-balance text-muted-foreground">
              {t.first}
            </p>
          </div>
        )}
      </div>
      {!first && (
        <div className={cn('fixed inset-x-0 top-[env(safe-area-inset-top)] z-20 h-0.5', late)}>
          {bar}
          <p role="status" className="sr-only">
            {t.again}
          </p>
        </div>
      )}
    </>
  )
}

function CannotStart({ problem, onAgain, rescue }: { problem: Exclude<StartProblem, 'newer'>; onAgain: () => void; rescue: Props['rescue'] }) {
  const t = useT().standalone.cannotStart
  return (
    <SignInFrame title={t.title} description={t[problem]}>
      <Button className="h-11" onClick={onAgain}>
        {t.again}
      </Button>
      {problem === 'other' && <WayOut onRestored={onAgain} rescue={rescue} />}
    </SignInFrame>
  )
}

function Silent() {
  const t = useT().standalone.silent
  return (
    <SignInFrame title={t.title}>
      <p role="status" className="text-sm text-muted-foreground">
        {t.text}
      </p>
    </SignInFrame>
  )
}

function Outdated({ onReload }: { onReload: () => void }) {
  const t = useT().standalone.outdated
  return (
    <SignInFrame title={t.title} description={t.text}>
      <Button className="h-11" onClick={onReload}>
        {t.reload}
      </Button>
    </SignInFrame>
  )
}
