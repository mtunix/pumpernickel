// The setup's training step (WelcomePage.tsx): a starter plan to add (StarterPlans.tsx).
import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePageData } from '../../common/page-data.ts'
import { formatKcal } from '../../common/units.ts'
import type { Energy } from '../../energy/nutrition-types.ts'
import { useT } from '../../i18n/index.ts'
import type { StarterResult } from '../setup-types.ts'
import { StarterPlans } from '../StarterPlans.tsx'
import { StepCard } from './step-parts.tsx'

/** The plan added: how much of what, and the plan's name. */
export type AddedPlan = { result: StarterResult; name: string }

/**
 * added: the plan this setup added already, shown in place of the plans on a way back (they would be refused, as the
 * plan has entries). nutrition: the kcal target was set up too, so say what training does to it.
 */
export function TrainingStep(props: {
  today: string
  nutrition: boolean
  added: AddedPlan | undefined
  onAdded: (added: AddedPlan) => void
  onNext: () => void
  onBack: () => void
}) {
  const all = useT()
  const t = all.setup.training
  const { added } = props
  const [pickingDays, setPickingDays] = useState(false)
  if (added)
    return (
      <StepCard
        title={t.addedTitle}
        action={
          <Button className="h-11" onClick={props.onNext}>
            {all.common.next} <ChevronRight />
          </Button>
        }
        onBack={props.onBack}
      >
        <p className="text-sm text-muted-foreground">{t.added(added.name, added.result.exercises, added.result.entries, added.result.groups)}</p>
        {props.nutrition && added.result.entries > 0 && <TargetWithTraining today={props.today} />}
      </StepCard>
    )
  return (
    // (While the days are picked, their own Back leads to the plans.)
    <StepCard title={t.title} description={t.description} onBack={pickingDays ? undefined : props.onBack} onSkip={props.onNext}>
      <StarterPlans withLibrary onPickingDays={setPickingDays} onAdded={(result, template) => props.onAdded({ result, name: template.name })} />
    </StepCard>
  )
}

/** The target shown before the plan was there, and today's now: Today shows the second, which would look like a mistake. */
function TargetWithTraining({ today }: { today: string }) {
  const t = useT().setup.training
  const energy = usePageData<Energy>(`/api/energy/${today}`).data
  if (!energy?.ready || energy.activityShare === 0) return null
  const training = energy.creditedPlannedKcal ?? 0
  const without = formatKcal(energy.target - training)
  return <p className="text-sm">{training > 0 ? t.targetToday(formatKcal(energy.target), without) : t.targetOnTrainingDays(without)}</p>
}
