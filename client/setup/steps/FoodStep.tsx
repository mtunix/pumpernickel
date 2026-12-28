// The setup's food data step, an admin's (WelcomePage.tsx).
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FoodImportPanel, useFoodImport } from '../../food-data/FoodImport.tsx'
import { FoodPacksPanel } from '../../food-data/FoodPacks.tsx'
import { useT } from '../../i18n/index.ts'
import { formatNumber } from '../../common/units.ts'
import { foodDataText } from '../../food-data/food-data-text.ts'
import type { Setup } from '../setup-types.ts'
import { StepCard } from './step-parts.tsx'

/** What the food search finds, and the food import: started by the server at its first start, shown as it goes. */
export function FoodStep({ setup, onNext, onImported }: { setup?: Setup; onNext: () => void; onImported: () => void }) {
  const all = useT()
  const t = all.setup.food
  const imports = useFoodImport(onImported)
  const running = imports.status?.state === 'running'
  return (
    <StepCard
      title={t.title}
      description={t.description}
      action={
        <Button className="h-11" onClick={onNext}>
          {all.common.next} <ChevronRight />
        </Button>
      }
    >
      <p className="text-sm">{setup ? foodDataText(setup.foods) : t.offline}</p>
      {setup?.foods.databaseMissing && <p className="text-sm text-muted-foreground">{running ? t.running : t.notRunning(formatNumber(1.5))}</p>}
      {(setup?.foods.databaseMissing || (imports.status && imports.status.state !== 'idle')) && (
        <FoodImportPanel imports={imports} databaseMissing={setup?.foods.databaseMissing} />
      )}
    </StepCard>
  )
}

/** The same step in the app without a server: the food country and its products to download; the setup goes on meanwhile. */
export function FoodPacksStep({ onNext }: { onNext: () => void }) {
  const all = useT()
  return (
    <StepCard
      title={all.setup.food.title}
      description={all.standalone.foods.step}
      action={
        <Button className="h-11" onClick={onNext}>
          {all.common.next} <ChevronRight />
        </Button>
      }
    >
      {/* (As high as its longest state, the offer: Next doesn't move while the foods come.) */}
      <div className="min-h-[21rem] text-sm">
        <FoodPacksPanel />
      </div>
    </StepCard>
  )
}
