import { CalendarDays, ChevronRight, ListChecks, UserRound } from 'lucide-react'
import { Card } from '@/components/ui/card'

// The pages behind "More". The diary adds "Foods" (own foods, recipes, combos) and "Data" (export/import) here.
export const morePageTitles = {
  plan: 'Plan',
  exercises: 'Exercises',
  profile: 'Profile & targets',
}

export type MorePageName = keyof typeof morePageTitles

const entries: { page: MorePageName; icon: typeof ListChecks; description: string }[] = [
  { page: 'plan', icon: CalendarDays, description: 'The weekly training plan' },
  { page: 'exercises', icon: ListChecks, description: 'Exercises, muscle groups, activity per set' },
  // { page: 'foods', ... }, { page: 'data', ... } — added by the diary
  { page: 'profile', icon: UserRound, description: 'Body, goal, macros and nutrient targets' },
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
