import { useEffect, useState } from 'react'
import { Apple, Check, ChevronRight, CircleAlert, Dumbbell, Upload } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { FoodImportPanel, useFoodImport } from '../food-data/FoodImport.tsx'
import { OntImportCard } from '../data/OntImportCard.tsx'
import { navigate, type Route } from '../app/router.ts'
import type { Energy, Profile } from '../energy/nutrition-types.ts'
import type { AppSettings } from '../app/app-settings.ts'
import { type Locale, localeNames, setLanguage, useLocale, useT } from '../i18n/index.ts'
import { locales } from '../../shared/locale.ts'
import {
  feetAndInches,
  feetAndInchesToCm,
  formatHeight,
  formatKcal,
  formatNumber,
  formatWeight,
  getUnits,
  inputNumber,
  parseNumber,
  setUnits,
  shownToKg,
  type UnitSystem,
  useUnits,
  weightUnit,
} from '../common/units.ts'
import { foodDataText } from './food-data.ts'
import type { Setup, StarterResult, Uses } from './setup-types.ts'
import { StarterPlans } from './StarterPlans.tsx'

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
 * The first-run setup at /welcome, one question per screen. Every step can be skipped, and "Skip setup" ends it; it
 * counts as done (PUT /api/setup) once skipped or its last screen is reached. What it saves goes through the app's
 * usual endpoints, so everything can be changed later under More.
 */
export function WelcomePage({ today }: { today: string }) {
  const t = useT().setup
  const [uses, setUses] = useState<Uses>({ training: true, nutrition: true })
  const [step, setStep] = useState<Step>('welcome')
  const [setup, setSetup] = useState<Setup>()
  const instanceSteps = setup?.instanceSteps === true // (not known yet: none; the food step comes after the others)
  const steps = stepsFor(uses, instanceSteps)
  const index = steps.indexOf(step)

  // reloaded when the food import finishes (the food step then says what the food data holds)
  function loadSetup(first = false) {
    api.get<Setup>('/api/setup').then(
      (loaded) => {
        setSetup(loaded)
        if (first && loaded.uses) setUses(loaded.uses)
      },
      () => {},
    )
  }

  useEffect(() => loadSetup(true), [])

  const next = () => {
    setStep(steps[index + 1])
    window.scrollTo?.({ top: 0 })
  }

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
          <img src="/icons/icon.svg" alt="" className="size-8 shrink-0" />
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
        {step === 'welcome' && <WelcomeStep onNext={next} />}
        {step === 'uses' && (
          <UsesStep
            uses={uses}
            onNext={(picked, units) => {
              setUses(picked)
              api.put('/api/setup', { uses: picked }).catch(() => {}) // only decides the steps and the first tab
              if (units && units !== getUnits()) {
                setUnits(units) // the next steps ask in these units already
                api.put<AppSettings>('/api/settings', { units }).catch(() => {}) // else it can be set under More → Settings
              }
              setStep(stepsFor(picked, instanceSteps)[2])
              window.scrollTo?.({ top: 0 })
            }}
          />
        )}
        {step === 'you' && <YouStep today={today} onNext={next} />}
        {step === 'training' && <TrainingStep onNext={next} />}
        {step === 'food' && <FoodStep setup={setup} onNext={next} onImported={() => loadSetup()} />}
        {step === 'done' && <DoneStep uses={uses} onDone={finish} />}
      </main>
    </div>
  )
}

/** A step's card: title, a line on it, its content and, at the bottom, its main button and "Skip". */
function StepCard(props: { title: string; description?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; onSkip?: () => void }) {
  const t = useT().setup
  return (
    <Card role="region" aria-label={props.title}>
      <CardHeader>
        <h2 className="font-heading text-lg font-semibold">{props.title}</h2>
        {props.description && <CardDescription>{props.description}</CardDescription>}
      </CardHeader>
      {props.children && <CardContent className="flex flex-col gap-4">{props.children}</CardContent>}
      {(props.action || props.onSkip) && (
        <CardFooter className="flex-col items-stretch gap-2 border-t bg-muted/50 py-3">
          {props.action}
          {props.onSkip && (
            <Button variant="ghost" className="h-11 text-muted-foreground" onClick={props.onSkip}>
              {t.skipStep}
            </Button>
          )}
        </CardFooter>
      )}
    </Card>
  )
}

/**
 * The very first question: the language & format, preselected from the browser ('auto' resolved). A choice shows at
 * once and is saved as that language (else it stays 'auto'); the starter content is added in it later on.
 */
function LanguageChoice() {
  const t = useT()
  const locale = useLocale()

  function choose(value: Locale) {
    setLanguage(value)
    api.put<AppSettings>('/api/settings', { language: value }).catch(() => {}) // else it can be set under More → Settings
  }

  return (
    <div role="radiogroup" aria-label={t.setup.language.label} className="flex flex-col gap-2">
      <span className="text-sm font-medium">{t.setup.language.label}</span>
      {locales.map((value) => (
        <ChoiceRow key={value} role="radio" label={localeNames[value]} checked={locale === value} onChange={() => choose(value)} />
      ))}
      <span className="text-sm text-muted-foreground">{t.setup.language.hint}</span>
    </div>
  )
}

function WelcomeStep({ onNext }: { onNext: () => void }) {
  const t = useT().setup.welcome
  const [ont, setOnt] = useState(false)
  return (
    <>
      <img src="/icons/icon.svg" alt="" className="mx-auto mt-2 size-24" />
      <StepCard
        title={t.title}
        description={t.description}
        action={
          <Button className="h-11" onClick={onNext}>
            {t.getStarted} <ChevronRight />
          </Button>
        }
      >
        <LanguageChoice />
        {!ont && (
          <Button variant="outline" className="h-11" onClick={() => setOnt(true)}>
            <Upload /> {t.ont}
          </Button>
        )}
      </StepCard>
      {ont && <OntImportCard />}
    </>
  )
}

/** A big tick box: a whole row to tap. */
function ChoiceRow(props: { checked: boolean; onChange: () => void; icon?: React.ReactNode; label: string; hint?: string; role?: 'checkbox' | 'radio' }) {
  return (
    <button
      type="button"
      role={props.role ?? 'checkbox'}
      aria-checked={props.checked}
      className={cn(
        'flex min-h-12 w-full items-center gap-3 rounded-lg border bg-background px-3 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        props.checked && 'border-primary ring-1 ring-primary',
      )}
      onClick={props.onChange}
    >
      {props.icon}
      <span className="flex flex-1 flex-col">
        <span className="font-medium">{props.label}</span>
        {props.hint && <span className="text-sm text-muted-foreground">{props.hint}</span>}
      </span>
      <span
        aria-hidden
        className={cn(
          'flex size-5 shrink-0 items-center justify-center rounded-full border',
          props.checked && 'border-primary bg-primary text-primary-foreground',
        )}
      >
        {props.checked && <Check className="size-3.5" />}
      </span>
    </button>
  )
}

/** How a unit system looks: "70 kg · 175 cm", "154 lb · 5′ 9″". */
export const unitsExample = (units: UnitSystem) => `${formatWeight(70, units, { digits: 0 })} · ${formatHeight(175, units)}`

function UsesStep(props: { uses: Uses; onNext: (uses: Uses, units?: UnitSystem) => void }) {
  const all = useT()
  const t = all.setup.uses
  const [uses, setUses] = useState(props.uses)
  const [units, setUnitsPicked] = useState(getUnits)
  return (
    <StepCard
      title={t.title}
      description={t.description}
      action={
        <Button className="h-11" disabled={!uses.training && !uses.nutrition} onClick={() => props.onNext(uses, units)}>
          {all.common.next} <ChevronRight />
        </Button>
      }
      onSkip={() => props.onNext(props.uses)}
    >
      <div className="flex flex-col gap-2">
        <ChoiceRow
          icon={<Dumbbell className="size-5 text-primary" aria-hidden />}
          label={t.training}
          hint={t.trainingHint}
          checked={uses.training}
          onChange={() => setUses({ ...uses, training: !uses.training })}
        />
        <ChoiceRow
          icon={<Apple className="size-5 text-primary" aria-hidden />}
          label={t.nutrition}
          hint={t.nutritionHint}
          checked={uses.nutrition}
          onChange={() => setUses({ ...uses, nutrition: !uses.nutrition })}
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

// The activity level of a day without training (PAL), in plain words (setup.you.levels).
const activityLevels = [
  { pal: 1.4, level: 'sitting' },
  { pal: 1.6, level: 'onFeet' },
  { pal: 1.8, level: 'physical' },
  { pal: 2.0, level: 'veryPhysical' },
] as const

// Paces as % of body weight a week (setup.you.paces).
const paces = {
  cut: [
    { pct: 0.25, pace: 'gently' },
    { pct: 0.5, pace: 'steady' },
    { pct: 0.75, pace: 'faster' },
  ],
  gain: [
    { pct: 0.1, pace: 'gently' },
    { pct: 0.25, pace: 'steady' },
  ],
} as const

// as typed, in the units shown: with imperial the height in feet and inches, the weight in lb
type You = {
  sex: string
  birthDate: string
  heightCm: string
  heightFt: string
  heightIn: string
  kg: string
  pal: number | null
  goal: string
  ratePct: number | null
}

/** Sex, birth date, height, today's weight, activity and goal: the profile and the first weigh-in, then the target. */
function YouStep({ today, onNext }: { today: string; onNext: () => void }) {
  const all = useT()
  const t = all.setup.you
  const units = useUnits()
  const imperial = units === 'imperial'
  const [you, setYou] = useState<You>({ sex: '', birthDate: '', heightCm: '', heightFt: '', heightIn: '', kg: '', pal: null, goal: '', ratePct: null })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [target, setTarget] = useState<number | null>()
  const complete = you.sex && you.birthDate && (imperial ? you.heightFt : you.heightCm) && you.kg && you.pal && you.goal

  // A profile there already (from an earlier try): its values to start from.
  useEffect(() => {
    api.get<Profile | null>('/api/profile').then(
      (profile) => {
        if (!profile) return
        setYou((last) => ({
          ...last,
          sex: profile.sex,
          birthDate: profile.birthDate,
          heightCm: inputNumber(profile.heightCm),
          heightFt: String(feetAndInches(profile.heightCm).feet),
          heightIn: inputNumber(feetAndInches(profile.heightCm).inches),
          pal: profile.pal,
          goal: profile.goal,
          ratePct: profile.ratePct,
        }))
      },
      () => {},
    )
  }, [])

  function pickGoal(goal: string) {
    const steady = goal === 'cut' ? 0.5 : goal === 'gain' ? 0.25 : 0
    setYou({ ...you, goal, ratePct: steady })
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await api.put('/api/profile', {
        validFrom: today,
        sex: you.sex,
        birthDate: you.birthDate,
        heightCm: imperial ? feetAndInchesToCm(parseNumber(you.heightFt), parseNumber(you.heightIn || '0')) : parseNumber(you.heightCm),
        pal: you.pal,
        goal: you.goal,
        goalMode: 'rate',
        ratePct: you.ratePct ?? 0,
      })
      await api.put(`/api/weights/${today}`, { kg: shownToKg(parseNumber(you.kg), units) }) // 154 lb: the exact kg
      setError('')
      const energy = await api.get<Energy>(`/api/energy/${today}`).catch(() => null)
      setTarget(energy?.ready ? energy.target : null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (target !== undefined)
    return (
      <StepCard
        title={all.setup.target.title}
        action={
          <Button className="h-11" onClick={onNext}>
            {all.common.next} <ChevronRight />
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">
          {target === null ? (
            all.setup.target.saved
          ) : (
            <>
              <span className="block text-3xl font-semibold text-foreground tabular-nums">{formatKcal(target)} kcal</span>
              {all.setup.target.perDay}
            </>
          )}
        </p>
        <p className="text-sm text-muted-foreground">{all.setup.target.changeLater}</p>
      </StepCard>
    )

  return (
    <form onSubmit={save} className="contents">
      <StepCard
        title={t.title}
        description={t.description}
        action={
          <Button type="submit" className="h-11" disabled={!complete || busy}>
            {all.common.save} <ChevronRight />
          </Button>
        }
        onSkip={onNext}
      >
        <Segmented
          label={t.sex}
          value={you.sex}
          options={[
            { value: 'female', label: t.female },
            { value: 'male', label: t.male },
          ]}
          onChange={(sex) => setYou({ ...you, sex })}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.birthDate} className="col-span-2">
            <Input type="date" className="h-11" value={you.birthDate} max={today} onChange={(e) => setYou({ ...you, birthDate: e.target.value })} required />
          </Field>
          {imperial ? (
            <div className="grid grid-cols-2 gap-2">
              <Field label={t.heightFt}>
                <Input inputMode="numeric" className="h-11" value={you.heightFt} onChange={(e) => setYou({ ...you, heightFt: e.target.value })} required />
              </Field>
              <Field label={t.inches}>
                <Input
                  inputMode="decimal"
                  aria-label={t.heightIn}
                  className="h-11"
                  value={you.heightIn}
                  onChange={(e) => setYou({ ...you, heightIn: e.target.value })}
                />
              </Field>
            </div>
          ) : (
            <Field label={t.heightCm}>
              <Input inputMode="decimal" className="h-11" value={you.heightCm} onChange={(e) => setYou({ ...you, heightCm: e.target.value })} required />
            </Field>
          )}
          <Field label={t.weightToday(weightUnit(units))}>
            <Input inputMode="decimal" className="h-11" value={you.kg} onChange={(e) => setYou({ ...you, kg: e.target.value })} required />
          </Field>
        </div>
        <div role="radiogroup" aria-label={t.activity} className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t.activityQuestion}</span>
          {activityLevels.map((level) => (
            <ChoiceRow
              key={level.pal}
              role="radio"
              label={t.levels[level.level].label}
              hint={t.levels[level.level].hint}
              checked={you.pal === level.pal}
              onChange={() => setYou({ ...you, pal: level.pal })}
            />
          ))}
        </div>
        <Segmented
          label={t.goal}
          value={you.goal}
          options={[
            { value: 'cut', label: t.cut },
            { value: 'maintain', label: t.maintain },
            { value: 'gain', label: t.gain },
          ]}
          onChange={pickGoal}
        />
        {(you.goal === 'cut' || you.goal === 'gain') && (
          <Segmented
            label={t.pace}
            value={String(you.ratePct)}
            options={paces[you.goal].map((pace) => ({
              value: String(pace.pct),
              label: t.paces[pace.pace],
              detail: `${formatNumber(pace.pct, { digits: 2 })} %`,
            }))}
            hint={t.paceHint}
            onChange={(pct) => setYou({ ...you, ratePct: Number(pct) })}
          />
        )}
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </StepCard>
    </form>
  )
}

function Field(props: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={cn('flex flex-col gap-1 text-sm', props.className)}>
      <span className="font-medium">{props.label}</span>
      {props.children}
    </label>
  )
}

/** A choice of a few, side by side; nothing picked until tapped. */
function Segmented(props: {
  label: string
  value: string
  options: { value: string; label: string; detail?: string }[]
  hint?: string
  onChange: (value: string) => void
}) {
  return (
    <div role="radiogroup" aria-label={props.label} className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{props.label}</span>
      <div className="flex gap-1 rounded-lg bg-muted p-1">
        {props.options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={props.value === option.value}
            aria-label={option.detail ? `${option.label}, ${option.detail}` : undefined}
            className={cn(
              'flex min-h-10 flex-1 flex-col items-center justify-center rounded-md px-2 py-1 text-sm font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              props.value === option.value && 'bg-background text-foreground shadow-sm',
            )}
            onClick={() => props.onChange(option.value)}
          >
            {option.label}
            {option.detail && <span className="text-xs font-normal text-muted-foreground">{option.detail}</span>}
          </button>
        ))}
      </div>
      {props.hint && <span className="text-xs text-muted-foreground">{props.hint}</span>}
    </div>
  )
}

function TrainingStep({ onNext }: { onNext: () => void }) {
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

/** What the food search finds, and the food import: started by the server at its first start, shown as it goes. */
function FoodStep({ setup, onNext, onImported }: { setup?: Setup; onNext: () => void; onImported: () => void }) {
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

function DoneStep({ uses, onDone }: { uses: Uses; onDone: (route: Route) => void }) {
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
