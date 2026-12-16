import { Apple, CalendarDays, ChevronRight, HardDriveDownload, Info, ListChecks, Pill, Settings, UserRound } from 'lucide-react'
import { Card } from '@/components/ui/card'
import type { MorePageName } from './router.ts'

// The pages behind "More".
export const morePageTitles: Record<MorePageName, string> = {
  plan: 'Plan',
  exercises: 'Exercises',
  foods: 'Foods',
  profile: 'Profile & targets',
  supplements: 'Supplements',
  data: 'Data',
  settings: 'Settings',
  about: 'About',
}

const entries: { page: MorePageName; icon: typeof ListChecks; description: string }[] = [
  { page: 'plan', icon: CalendarDays, description: 'The weekly training plan' },
  { page: 'exercises', icon: ListChecks, description: 'Exercises, muscle groups, activity per set' },
  { page: 'foods', icon: Apple, description: 'Your foods, corrected products, recipes and combos' },
  { page: 'profile', icon: UserRound, description: 'Body, goal, macros, nutrient targets and meals' },
  { page: 'supplements', icon: Pill, description: 'What you take, creatine and its water, past periods' },
  { page: 'data', icon: HardDriveDownload, description: 'Download your data, import from OpenNutriTracker, food database' },
  { page: 'settings', icon: Settings, description: 'Units' },
  { page: 'about', icon: Info, description: 'Licence, source code and data sources' },
]

export function MorePage({ onOpen }: { onOpen: (page: MorePageName) => void }) {
  return (
    <Card className="gap-0 py-0">
      <ul className="divide-y">
        {entries.map(({ page, icon: Icon, description }) => (
          <li key={page}>
            <button
              type="button"
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left outline-none focus-visible:bg-muted"
              onClick={() => onOpen(page)}
            >
              <Icon className="size-5 text-primary" aria-hidden />
              <span className="flex flex-1 flex-col">
                <span className="font-medium">{morePageTitles[page]}</span>
                <span className="text-sm text-muted-foreground">{description}</span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
}
