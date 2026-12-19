// The setup's last step (WelcomePage.tsx): where to go first.
import { useEffect } from 'react'
import { Apple, Dumbbell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '../../common/api.ts'
import type { Route } from '../../app/router.ts'
import { useT } from '../../i18n/index.ts'
import type { Uses } from '../setup-types.ts'
import { StepCard } from './WelcomeStep.tsx'

export function DoneStep({ uses, onDone }: { uses: Uses; onDone: (route: Route) => void }) {
  const t = useT().setup.done
  // Marked done on arrival: leaving from here in any way doesn't bring the setup back.
  useEffect(() => {
    api.put('/api/setup', { done: true }).catch(() => {})
  }, [])
  const set = { label: t.firstSet, route: { tab: 'training' } as Route, icon: <Dumbbell /> }
  const meal = { label: t.firstMeal, route: { tab: 'today' } as Route, icon: <Apple /> }
  const [first, second] = uses.training ? [set, uses.nutrition ? meal : undefined] : [meal, undefined]
  return (
    <StepCard title={t.title} description={t.description}>
      <Button className="h-11" onClick={() => onDone(first.route)}>
        {first.icon} {first.label}
      </Button>
      {second && (
        <Button variant="outline" className="h-11" onClick={() => onDone(second.route)}>
          {second.icon} {second.label}
        </Button>
      )}
    </StepCard>
  )
}
