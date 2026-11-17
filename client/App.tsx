import { Dumbbell } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ExercisesPage } from './ExercisesPage.tsx'
import { HistoryPage } from './HistoryPage.tsx'
import { PlanPage } from './PlanPage.tsx'
import { TodayPage } from './TodayPage.tsx'

/** Today's date on this device, as "YYYY-MM-DD". */
function localToday() {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function App() {
  return (
    <Tabs defaultValue="today" className="min-h-svh gap-0 bg-muted">
      <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur-lg">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <div className="flex items-center gap-2 font-semibold">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Dumbbell className="size-4" />
            </span>
            <span className="hidden sm:inline">Training</span>
          </div>
          <TabsList className="ml-auto">
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="plan">Plan</TabsTrigger>
            <TabsTrigger value="exercises">Exercises</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl px-4 pt-4 pb-16">
        {/* Radix only mounts the active tab, so each page loads fresh when opened. */}
        <TabsContent value="today">
          <TodayPage today={localToday()} />
        </TabsContent>
        <TabsContent value="plan">
          <PlanPage />
        </TabsContent>
        <TabsContent value="exercises">
          <ExercisesPage />
        </TabsContent>
        <TabsContent value="history">
          <HistoryPage today={localToday()} />
        </TabsContent>
      </main>
    </Tabs>
  )
}
