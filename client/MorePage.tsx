import { Apple, CalendarDays, ChevronRight, HardDriveDownload, Info, ListChecks, Pill, Settings, UserRound } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { useT } from './i18n/index.ts'
import type { MorePageName } from './router.ts'

// The pages behind "More" (titles and descriptions: t.app.morePages, t.app.moreDescriptions).
const entries: { page: MorePageName; icon: typeof ListChecks }[] = [
  { page: 'plan', icon: CalendarDays },
  { page: 'exercises', icon: ListChecks },
  { page: 'foods', icon: Apple },
  { page: 'profile', icon: UserRound },
  { page: 'supplements', icon: Pill },
  { page: 'data', icon: HardDriveDownload },
  { page: 'settings', icon: Settings },
  { page: 'about', icon: Info },
]

export function MorePage({ onOpen }: { onOpen: (page: MorePageName) => void }) {
  const t = useT()
  return (
    <Card className="gap-0 py-0">
      <ul className="divide-y">
        {entries.map(({ page, icon: Icon }) => (
          <li key={page}>
            <button
              type="button"
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left outline-none focus-visible:bg-muted"
              onClick={() => onOpen(page)}
            >
              <Icon className="size-5 text-primary" aria-hidden />
              <span className="flex flex-1 flex-col">
                <span className="font-medium">{t.app.morePages[page]}</span>
                <span className="text-sm text-muted-foreground">{t.app.moreDescriptions[page]}</span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
}
