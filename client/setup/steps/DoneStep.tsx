// The setup's last step (WelcomePage.tsx): where to go first, and without a server the app to install.
import { useEffect } from 'react'
import { Apple, Dumbbell, MonitorDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '../../common/api.ts'
import { useInstall } from '../../common/install.ts'
import { standalone } from '../../common/standalone.ts'
import type { Route } from '../../app/router.ts'
import { useT } from '../../i18n/index.ts'
import type { Uses } from '../setup-types.ts'
import { StepCard } from './step-parts.tsx'

export function DoneStep({ uses, onDone }: { uses: Uses; onDone: (route: Route) => void }) {
  const all = useT()
  const t = all.setup.done
  const install = useInstall()
  // Marked done on arrival: leaving from here in any way doesn't bring the setup back.
  useEffect(() => {
    api.put('/api/setup', { done: true }).catch(() => {})
  }, [])
  const set = { label: t.firstSet, route: { tab: 'training' } as Route, icon: <Dumbbell /> }
  const meal = { label: t.firstMeal, route: { tab: 'today', addFood: true } as Route, icon: <Apple /> }
  const [first, second] = uses.training ? [set, uses.nutrition ? meal : undefined] : [meal, undefined]
  return (
    <StepCard title={t.title} description={t.description}>
      {standalone && <p className="text-sm">{all.standalone.done}</p>}
      <Button className="h-11" onClick={() => onDone(first.route)}>
        {first.icon} {first.label}
      </Button>
      {second && (
        <Button variant="outline" className="h-11" onClick={() => onDone(second.route)}>
          {second.icon} {second.label}
        </Button>
      )}
      {/* (Last: the browser's offer may come once the others are there, and must not move them.) */}
      {standalone && install && (
        <div className="flex flex-col gap-2 border-t pt-4">
          <p className="text-sm">{all.standalone.installWhy}</p>
          <Button variant="outline" className="h-11" onClick={install}>
            <MonitorDown /> {all.standalone.device.install}
          </Button>
        </div>
      )}
    </StepCard>
  )
}
