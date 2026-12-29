// The setup's step about you, with nutrition (WelcomePage.tsx): the profile and the first weigh-in, then the target
// they give.
import { type Dispatch, type SetStateAction, useState } from 'react'
import { ChevronRight, CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { Field } from '../../body/form-fields.tsx'
import { useWaistEvery } from '../../body/waist-setting.ts'
import { type AppSettings, applySettings } from '../../app/app-settings.ts'
import { api } from '../../common/api.ts'
import { usePageData } from '../../common/page-data.ts'
import { writes } from '../../offline/writes.ts'
import type { Energy, Profile } from '../../energy/nutrition-types.ts'
import { useT } from '../../i18n/index.ts'
import { feetAndInches, feetAndInchesToCm, formatKcal, formatNumber, inputNumber, parseNumber, shownToKg, useUnits, weightUnit } from '../../common/units.ts'
import { defaultWaistEvery } from '../../../shared/waist.ts'
import { ChoiceRow, StepCard } from './step-parts.tsx'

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
export type You = {
  sex: string
  birthDate: string
  heightCm: string
  heightFt: string
  heightIn: string
  kg: string
  waist?: boolean // whether to measure it; as the setting has it until answered
  pal: number | null
  goal: string
  ratePct: number | null
}

const nothing: You = { sex: '', birthDate: '', heightCm: '', heightFt: '', heightIn: '', kg: '', pal: null, goal: '', ratePct: null }

/** The step filled in from a profile there already (from an earlier try, or the app used before); today's weight is asked. */
function fromProfile(profile: Profile): You {
  const { feet, inches } = feetAndInches(profile.heightCm)
  return {
    ...nothing,
    sex: profile.sex,
    birthDate: profile.birthDate,
    heightCm: inputNumber(profile.heightCm),
    heightFt: String(feet),
    heightIn: inputNumber(inches),
    pal: profile.pal,
    goal: profile.goal,
    ratePct: profile.goalMode === 'rate' ? profile.ratePct : null, // a pace in kcal is none of the presets
  }
}

/**
 * Sex, birth date, height, today's weight, whether to measure the waist, activity and goal: the profile and the first
 * weigh-in, then the target. answers: what was answered so far, the wizard's, so that it is there on a way back to the
 * step.
 */
export function YouStep(props: {
  today: string
  answers: Partial<You>
  onAnswers: Dispatch<SetStateAction<Partial<You>>>
  onNext: () => void
  onBack: () => void
}) {
  const { today, answers, onAnswers: setAnswers, onNext, onBack } = props
  const all = useT()
  const t = all.setup.you
  const units = useUnits()
  const imperial = units === 'imperial'
  const profile = usePageData<Profile | null>('/api/profile').data
  // What is answered here, over the profile there already: it may be read after the first answers.
  const you: You = { ...(profile ? fromProfile(profile) : nothing), ...answers }
  const answer = (fields: Partial<You>) => setAnswers((last) => ({ ...last, ...fields }))
  const waistEvery = useWaistEvery()
  const waist = you.waist ?? waistEvery !== null
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [target, setTarget] = useState<number | null>()
  const complete = you.sex && you.birthDate && (imperial ? you.heightFt : you.heightCm) && you.kg && you.pal && you.goal

  function pickGoal(goal: string) {
    if (goal === you.goal) return
    const steady = goal === 'cut' ? 0.5 : goal === 'gain' ? 0.25 : 0
    answer({ goal, ratePct: steady })
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      // The settings there already stay (macros, goal weight, an accepted base): only the answers go over them. Left as
      // shown, the height keeps its exact cm and the pace its own percentage or kcal.
      const known = profile === undefined ? await api.get<Profile | null>('/api/profile') : profile
      const heightAnswered = imperial ? (answers.heightFt ?? answers.heightIn) !== undefined : answers.heightCm !== undefined
      await api.put('/api/profile', {
        ...known,
        validFrom: today,
        sex: you.sex,
        birthDate: you.birthDate,
        pal: you.pal,
        goal: you.goal,
        ...(heightAnswered && {
          heightCm: imperial ? feetAndInchesToCm(parseNumber(you.heightFt), parseNumber(you.heightIn || '0')) : parseNumber(you.heightCm),
        }),
        ...(answers.ratePct !== undefined && { goalMode: 'rate', ratePct: you.ratePct }),
      })
      await api.send(writes.weighIn({ date: today }, shownToKg(parseNumber(you.kg), units))) // 154 lb: the exact kg
      if (answers.waist !== undefined)
        applySettings(await api.put<AppSettings>('/api/settings', { waistEvery: answers.waist ? (waistEvery ?? defaultWaistEvery) : null }))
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
        onBack={() => setTarget(undefined)}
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
        onBack={onBack}
        onSkip={onNext}
      >
        <Segmented
          label={t.sex}
          value={you.sex}
          options={[
            { value: 'female', label: t.female },
            { value: 'male', label: t.male },
          ]}
          onChange={(sex) => answer({ sex })}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.birthDate} className="col-span-2">
            <Input type="date" className="h-11" value={you.birthDate} max={today} onChange={(e) => answer({ birthDate: e.target.value })} required />
          </Field>
          {imperial ? (
            <div className="grid grid-cols-2 gap-2">
              <Field label={t.heightFt}>
                <Input inputMode="numeric" className="h-11" value={you.heightFt} onChange={(e) => answer({ heightFt: e.target.value })} required />
              </Field>
              <Field label={t.inches}>
                <Input
                  inputMode="decimal"
                  aria-label={t.heightIn}
                  className="h-11"
                  value={you.heightIn}
                  onChange={(e) => answer({ heightIn: e.target.value })}
                />
              </Field>
            </div>
          ) : (
            <Field label={t.heightCm}>
              <Input inputMode="decimal" className="h-11" value={you.heightCm} onChange={(e) => answer({ heightCm: e.target.value })} required />
            </Field>
          )}
          <Field label={t.weightToday(weightUnit(units))}>
            <Input inputMode="decimal" className="h-11" value={you.kg} onChange={(e) => answer({ kg: e.target.value })} required />
          </Field>
        </div>
        <ChoiceRow label={t.waist} hint={t.waistHint} checked={waist} onChange={() => answer({ waist: !waist })} />
        <div role="radiogroup" aria-label={t.activity} className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t.activityQuestion}</span>
          {activityLevels.map((level) => (
            <ChoiceRow
              key={level.pal}
              role="radio"
              label={t.levels[level.level].label}
              hint={t.levels[level.level].hint}
              checked={you.pal === level.pal}
              onChange={() => answer({ pal: level.pal })}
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
            onChange={(pct) => answer({ ratePct: Number(pct) })}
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
