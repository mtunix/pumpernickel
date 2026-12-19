// The setup's training step (WelcomePage.tsx): a starter plan to add (StarterPlans.tsx).
import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '../../i18n/index.ts'
import type { StarterResult } from '../setup-types.ts'
import { StarterPlans } from '../StarterPlans.tsx'
import { StepCard } from './WelcomeStep.tsx'

export function TrainingStep({ onNext }: { onNext: () => void }) {
  const all = useT()
  const t = all.setup.training
  const [added, setAdded] = useState<{ result: StarterResult; name: string }>()
  if (added)
    return (
      <StepCard
        title={t.addedTitle}
        action={
          <Button className="h-11" onClick={onNext}>
            {all.common.next} <ChevronRight />
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">{t.added(added.name, added.result.exercises, added.result.entries, added.result.groups)}</p>
      </StepCard>
    )
  return (
    <StepCard title={t.title} description={t.description} onSkip={onNext}>
      <StarterPlans withLibrary onAdded={(result, template) => setAdded({ result, name: template.name })} />
    </StepCard>
  )
}
