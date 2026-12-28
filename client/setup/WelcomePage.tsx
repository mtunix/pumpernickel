// The first-run setup: the wizard (what is asked, in which order, and the frame around it) and the step that picks
// what the app is used for and the units. The other steps are in steps/, one file each, with what every step uses
// (StepCard, ChoiceRow) in step-parts.tsx.
import { useState } from 'react'
import { Apple, ChevronRight, Dumbbell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { navigate, type Route } from '../app/router.ts'
import type { AppSettings } from '../app/app-settings.ts'
import { useT } from '../i18n/index.ts'
import { formatHeight, formatWeight, getUnits, setUnits, type UnitSystem, useUnits } from '../common/units.ts'
import type { Setup, Uses } from './setup-types.ts'
import { ChoiceRow, StepCard } from './steps/step-parts.tsx'
import { WelcomeStep } from './steps/WelcomeStep.tsx'
import { type You, YouStep } from './steps/YouStep.tsx'
import { type AddedPlan, TrainingStep } from './steps/TrainingStep.tsx'
import { FoodPacksStep, FoodStep } from './steps/FoodStep.tsx'
import { DoneStep } from './steps/DoneStep.tsx'
import { fileUrl } from '../common/base.ts'
import { standalone } from '../common/standalone.ts'

type Step = 'welcome' | 'uses' | 'you' | 'training' | 'food' | 'done'

/**
 * The steps for what the app is used for: "You" and food data only for nutrition, the plan only for training. The food
 * data is the instance's step (its import is one for everyone): only with instanceSteps, an admin's while no admin has
 * finished the setup (server/setup/setup.ts).
 */
export function stepsFor(uses: Uses, instanceSteps = true): Step[] {
  return [
    'welcome',
    'uses',
    ...(uses.nutrition ? (['you'] as const) : []),
    ...(uses.training ? (['training'] as const) : []),
    ...(uses.nutrition && instanceSteps ? (['food'] as const) : []),
    'done',
  ]
}

/**
 * The first-run setup at /welcome, one question per screen, with a way back to the one before. Every step can be
 * skipped, and "Skip setup" ends it; it counts as done (PUT /api/setup) once skipped or its last screen is reached. What
 * it saves goes through the app's usual endpoints, so everything can be changed later under More.
 */
export function WelcomePage({ today }: { today: string }) {
  const t = useT().setup
  const [picked, setPicked] = useState<Uses>()
  const [step, setStep] = useState<Step>('welcome')
  // What the steps left behind keep for a way back to them.
  const [you, setYou] = useState<Partial<You>>({})
  const [addedPlan, setAddedPlan] = useState<AddedPlan>()
  // reloaded when the food import finishes (the food step then says what the food data holds)
  const setupRead = usePageData<Setup>('/api/setup')
  const setup = setupRead.data
  const uses = picked ?? setup?.uses ?? { training: true, nutrition: true } // as chosen here, else in an earlier try
  // (not known yet: none; the food step comes after the others)
  const instanceSteps = setup?.instanceSteps === true
  const steps = stepsFor(uses, instanceSteps)
  const index = steps.indexOf(step)

  function go(to: Step) {
    setStep(to)
    window.scrollTo?.({ top: 0 })
  }
  const next = () => go(steps[index + 1])
  const back = () => go(steps[index - 1])

  /** Ends the setup and opens the app; not being able to save it only means it comes up again next time. */
  async function finish(route: Route) {
    await api.put('/api/setup', { done: true }).catch(() => {})
    navigate(route, { replace: true })
    window.scrollTo?.({ top: 0 })
  }

  return (
    <div className="min-h-svh bg-muted">
      <header className="sticky top-0 z-10 border-b bg-background/80 pt-[env(safe-area-inset-top)] backdrop-blur-lg">
        <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-3">
          <img src={fileUrl('icons/icon.svg')} alt="" className="size-8 shrink-0" />
          <ol aria-label={t.stepOf(index + 1, steps.length)} className="flex flex-1 justify-center gap-1.5">
            {steps.map((s, i) => (
              <li key={s} className={cn('size-2 rounded-full bg-border', i <= index && 'bg-primary')} />
            ))}
          </ol>
          {step !== 'done' ? (
            <Button variant="ghost" className="-mr-2 h-11 text-muted-foreground" onClick={() => finish({ tab: 'today' })}>
              {t.skipSetup}
            </Button>
          ) : (
            <span className="h-11 w-8" />
          )}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        {/* (Without a server the step may say that there was data before: known first, as that would push it down.) */}
        {step === 'welcome' && !(standalone && setupRead.loading) && <WelcomeStep empty={setup?.needed === true} onNext={next} />}
        {step === 'uses' && (
          <UsesStep
            uses={uses}
            onBack={back}
            onSkip={() => {
              setPicked(uses) // as shown: a choice of an earlier try, read later, doesn't change the steps under the way
              next()
            }}
            onNext={(picked, units) => {
              setPicked(picked)
              api.put('/api/setup', { uses: picked }).catch(() => {}) // only decides the steps and the first tab
              if (units !== getUnits()) {
                setUnits(units) // the next steps ask in these units already
                setYou(({ heightCm: _cm, heightFt: _ft, heightIn: _in, kg: _kg, ...rest }) => rest) // (those were typed in the other units)
                api.put<AppSettings>('/api/settings', { units }).catch(() => {}) // else it can be set under More → Settings
              }
              go(stepsFor(picked, instanceSteps)[2])
            }}
          />
        )}
        {step === 'you' && <YouStep today={today} answers={you} onAnswers={setYou} onNext={next} onBack={back} />}
        {step === 'training' && <TrainingStep today={today} nutrition={uses.nutrition} added={addedPlan} onAdded={setAddedPlan} onNext={next} onBack={back} />}
        {step === 'food' &&
          (standalone ? <FoodPacksStep onNext={next} onBack={back} /> : <FoodStep setup={setup} onNext={next} onBack={back} onImported={setupRead.reload} />)}
        {step === 'done' && <DoneStep uses={uses} onDone={finish} />}
      </main>
    </div>
  )
}

/** How a unit system looks: "70 kg · 175 cm", "154 lb · 5′ 9″". */
export const unitsExample = (units: UnitSystem) => `${formatWeight(70, units, { digits: 0 })} · ${formatHeight(175, units)}`

function UsesStep(props: { uses: Uses; onNext: (uses: Uses, units: UnitSystem) => void; onBack: () => void; onSkip: () => void }) {
  const all = useT()
  const t = all.setup.uses
  // Until something is ticked here, as the server has it: its answer may come after the step.
  const [ticked, setTicked] = useState<Uses>()
  const uses = ticked ?? props.uses
  const [unitsPicked, setUnitsPicked] = useState<UnitSystem>()
  const unitsNow = useUnits()
  const units = unitsPicked ?? unitsNow
  return (
    <StepCard
      title={t.title}
      description={t.description}
      action={
        <Button className="h-11" disabled={!uses.training && !uses.nutrition} onClick={() => props.onNext(uses, units)}>
          {all.common.next} <ChevronRight />
        </Button>
      }
      onBack={props.onBack}
      onSkip={props.onSkip}
    >
      <div className="flex flex-col gap-2">
        <ChoiceRow
          icon={<Dumbbell className="size-5 text-primary" aria-hidden />}
          label={t.training}
          hint={t.trainingHint}
          checked={uses.training}
          onChange={() => setTicked({ ...uses, training: !uses.training })}
        />
        <ChoiceRow
          icon={<Apple className="size-5 text-primary" aria-hidden />}
          label={t.nutrition}
          hint={t.nutritionHint}
          checked={uses.nutrition}
          onChange={() => setTicked({ ...uses, nutrition: !uses.nutrition })}
        />
      </div>
      <div role="radiogroup" aria-label={all.settings.units.title} className="flex flex-col gap-2">
        <span className="text-sm font-medium">{all.settings.units.title}</span>
        <div className="grid grid-cols-2 gap-2">
          {(['metric', 'imperial'] as const).map((value) => (
            <ChoiceRow
              key={value}
              role="radio"
              label={all.settings.units[value]}
              hint={unitsExample(value)}
              checked={units === value}
              onChange={() => setUnitsPicked(value)}
            />
          ))}
        </div>
      </div>
    </StepCard>
  )
}
