import { useEffect, useRef, useState } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { AdaptiveTdeeCard } from '../energy/AdaptiveTdeeCard.tsx'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { NotLoaded } from '../common/NotLoaded.tsx'
import { formatShortDay } from '../common/dates.ts'
import { getT, useT } from '../i18n/index.ts'
import { dailyDeficit, paceKgPerWeek, type Goal } from '../../shared/energy.ts'
import type { Profile, ProfileSettings, WeightInfo } from '../energy/nutrition-types.ts'
import {
  feetAndInches,
  feetAndInchesToCm,
  formatNumber,
  formatWeight,
  getUnits,
  inputNumber,
  kgToShown,
  perBodyWeightUnit,
  perKgToShown,
  shownToKg,
  shownToPerKg,
  type UnitSystem,
  useUnits,
  weightUnit,
} from '../common/units.ts'

// The form keeps every value as typed text, in the units shown (imperial: the height in feet and inches, the goal
// weight in lb, macros in g/lb); numbers are converted when saving.
type Form = Record<Exclude<keyof ProfileSettings, 'validFrom'>, string> & { heightFt: string; heightIn: string }

const textFields = ['sex', 'birthDate', 'goal', 'goalMode', 'macroMode', 'tdeeMode'] as const

/** The fields shown in other units with imperial: stored value → text, text → stored value. */
const converted = {
  goalWeightKg: { shown: (kg: number, units: UnitSystem) => kgToShown(kg, units), stored: shownToKg },
  proteinPerKg: { shown: perKgToShown, stored: shownToPerKg },
  fatPerKg: { shown: perKgToShown, stored: shownToPerKg },
} as const
const isConverted = (key: string): key is keyof typeof converted => key in converted

function toForm(settings: Partial<ProfileSettings>, units: UnitSystem): Form {
  const form = { heightFt: '', heightIn: '' } as Form
  for (const [key, value] of Object.entries(settings)) {
    if (key === 'validFrom') continue // (a change applies from the date chosen on the page)
    // The activity share is entered in %; with imperial some are shown converted, to 2 decimals. Numbers as a field
    // holds them (a decimal comma in German).
    const shown =
      key === 'activityShare'
        ? Math.round(Number(value) * 100)
        : isConverted(key) && typeof value === 'number' && units === 'imperial'
          ? inputNumber(converted[key].shown(value, units), 2)
          : value
    form[key as keyof Form] = shown === null || shown === undefined ? '' : typeof shown === 'number' ? inputNumber(shown, 6) : String(shown)
  }
  if (units === 'imperial' && typeof settings.heightCm === 'number') {
    const { feet, inches } = feetAndInches(settings.heightCm)
    Object.assign(form, { heightFt: String(feet), heightIn: inputNumber(inches, 1) })
  }
  return form
}

/**
 * The profile to save. A converted field left as it was shown keeps its stored value (so saving in imperial doesn't
 * move 175 cm to 175.01 cm); one that was changed is converted exactly (5′ 11″ = 180.34 cm).
 */
function fromForm(form: Form, validFrom: string, units: UnitSystem, initial: { form: Form; profile: Partial<ProfileSettings> }) {
  const profile: Record<string, unknown> = { validFrom }
  const number = (text: string) => Number(text.replace(',', '.'))
  for (const [key, value] of Object.entries(form)) {
    if (key === 'heightFt' || key === 'heightIn') continue
    if ((textFields as readonly string[]).includes(key)) profile[key] = value
    else if (key === 'adaptiveBaseKcal' || key === 'adaptiveActivityKcal' || key === 'goalWeightKg') profile[key] = value.trim() === '' ? null : number(value)
    else profile[key] = number(value)
    if (units === 'imperial' && isConverted(key) && typeof profile[key] === 'number') {
      const unchanged = initial.form[key] === value && typeof initial.profile[key] === 'number'
      profile[key] = unchanged ? initial.profile[key] : converted[key].stored(profile[key] as number, units)
    }
  }
  if (units === 'imperial') {
    const unchanged = initial.form.heightFt === form.heightFt && initial.form.heightIn === form.heightIn
    profile.heightCm =
      unchanged && initial.profile.heightCm !== undefined
        ? initial.profile.heightCm
        : feetAndInchesToCm(number(form.heightFt), form.heightIn.trim() ? number(form.heightIn) : 0)
  }
  profile.activityShare = Number(profile.activityShare) / 100
  return profile
}

const weightText = (kg: number, units: UnitSystem) => formatWeight(kg, units, { digits: 2 })

/**
 * What the pace means for this body weight (the 7-day average), with the server's own pace math (shared/energy.ts):
 * "0.5 %" → kg a week and kcal a day, "500 kcal" → % and kg a week (lb with imperial).
 */
export function paceHint(goal: string, goalMode: string, value: string, weight: WeightInfo | null, units: UnitSystem = getUnits()) {
  const amount = Number(value.replace(',', '.'))
  const kgText = (kg: number) => weightText(kg, units)
  const t = getT().profile.pace
  if (goal === 'maintain' || !(amount > 0)) return undefined
  if (!weight) return t.noWeight(weightUnit(units))
  const pace = { goal, goalMode, ratePct: amount, fixedKcal: amount } as Goal
  const perWeekKg = Math.abs(paceKgPerWeek(pace, weight.kg))
  const kcalPerDay = Math.abs(dailyDeficit(pace, weight.kg))
  const direction = goal === 'cut' ? 'cut' : 'gain'
  const first =
    goalMode === 'kcal'
      ? t.byKcal(direction, kgText(perWeekKg), formatNumber((perWeekKg / weight.kg) * 100, { digits: 2, fixed: true }), kgText(weight.kg))
      : t.byRate(direction, kgText(perWeekKg), formatNumber(kcalPerDay, { digits: 0 }))
  return t.full(first, kgText(perWeekKg * (30 / 7)), kgText(weight.kg))
}

/** Body, goal, macros, nutrient targets and daily base. Saving starts a new version from the "applies from" date. */
export function ProfilePage({ today }: { today: string }) {
  // saved: null before the profile was filled in (then the form starts from the defaults).
  const { data: saved, failed, error, save, reload } = usePageData<Profile | null>('/api/profile')
  const defaults = usePageData<Partial<ProfileSettings>>(saved === null ? '/api/profile/defaults' : null)
  // The fields changed and not saved yet (in the units they were typed in), over what is loaded: reading it again (after a
  // sync, or once the adaptive card saved a version) never undoes them, and the other fields follow it.
  const [typed, setTyped] = useState<{ units: UnitSystem; fields: Partial<Form> }>()
  const sent = useRef<Form>(undefined) // saved so, and not read again since
  const [chosenDate, setChosenDate] = useState<string>()
  const [message, setMessage] = useState('')
  const weight = usePageData<WeightInfo | null>(`/api/weight/${today}`).data ?? null // for the pace hint
  const units = useUnits()
  const t = useT()
  const p = t.profile

  // Read again after a save: the page shows the version in force (another one, when a past date was saved before it), so
  // what was saved goes. What was typed since it was sent isn't saved yet: it stays.
  useEffect(() => {
    const form = sent.current
    sent.current = undefined
    if (!form) return
    const unsaved = ([key, value]: [string, string]) => form[key as keyof Form] !== value
    setTyped((typed) => typed && { ...typed, fields: Object.fromEntries(Object.entries(typed.fields).filter(unsaved)) })
  }, [saved])

  if (failed || defaults.failed) return <NotLoaded onRetry={failed ? reload : defaults.reload} />
  if (saved === undefined || (!saved && !defaults.data)) return null

  // A new profile: sex and goal are chosen, not preselected (Save waits for both).
  const empty = { sex: '', goal: '', birthDate: '', heightCm: undefined } as unknown as Partial<ProfileSettings>
  const profile = saved ?? { ...defaults.data, ...empty }
  const initial = toForm(profile, units)
  const form: Form = { ...initial, ...(typed?.units === units && typed.fields) }
  const validFrom = chosenDate ?? today

  const chosen = !!form.sex && !!form.goal
  const set = (key: keyof Form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { value } = event.target
    setTyped((typed) => ({ units, fields: { ...(typed?.units === units && typed.fields), [key]: value } }))
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const done = await save(api.put<Profile>('/api/profile', fromForm(form, validFrom, units, { form: initial, profile })))
    setMessage(done ? p.savedFrom(formatShortDay(validFrom)) : '')
    if (!done) return
    sent.current = form
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{p.body.title}</h2>
          <CardDescription>{p.body.description}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <Field label={p.body.sex}>
            <NativeSelect className="w-full" value={form.sex} onChange={set('sex')} required>
              {!form.sex && <NativeSelectOption value="">{p.body.choose}</NativeSelectOption>}
              <NativeSelectOption value="male">{p.body.male}</NativeSelectOption>
              <NativeSelectOption value="female">{p.body.female}</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field label={p.body.birthDate}>
            <Input type="date" value={form.birthDate} onChange={set('birthDate')} required />
          </Field>
          {units === 'imperial' ? (
            <HeightFields feet={form.heightFt} inches={form.heightIn} onFeet={set('heightFt')} onInches={set('heightIn')} />
          ) : (
            <Field label={p.body.heightCm}>
              <NumberInput value={form.heightCm} onChange={set('heightCm')} />
            </Field>
          )}
          <Field label={p.body.pal} hint={p.body.palHint(formatNumber(1.4))}>
            <NumberInput value={form.pal} onChange={set('pal')} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{p.goal.title}</h2>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <Field label={p.goal.goal}>
            <NativeSelect className="w-full" value={form.goal} onChange={set('goal')} required>
              {!form.goal && <NativeSelectOption value="">{p.body.choose}</NativeSelectOption>}
              <NativeSelectOption value="cut">{p.goal.cut}</NativeSelectOption>
              <NativeSelectOption value="maintain">{p.goal.maintain}</NativeSelectOption>
              <NativeSelectOption value="gain">{p.goal.gain}</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field label={p.goal.goalWeight(weightUnit(units))} hint={p.goal.goalWeightHint}>
            <NumberInput value={form.goalWeightKg ?? ''} onChange={set('goalWeightKg')} required={false} />
          </Field>
          {(form.goal === 'cut' || form.goal === 'gain') && (
            <>
              <Field label={p.goal.paceIn}>
                <NativeSelect className="w-full" value={form.goalMode} onChange={set('goalMode')}>
                  <NativeSelectOption value="rate">{p.goal.paceRate}</NativeSelectOption>
                  <NativeSelectOption value="kcal">{p.goal.paceKcal}</NativeSelectOption>
                </NativeSelect>
              </Field>
              {form.goalMode === 'rate' ? (
                <Field label={p.goal.ratePct} hint={paceHint(form.goal, 'rate', form.ratePct, weight, units)}>
                  <NumberInput value={form.ratePct} onChange={set('ratePct')} />
                </Field>
              ) : (
                <Field label={form.goal === 'cut' ? p.goal.deficit : p.goal.surplus} hint={paceHint(form.goal, 'kcal', form.fixedKcal, weight, units)}>
                  <NumberInput value={form.fixedKcal} onChange={set('fixedKcal')} />
                </Field>
              )}
            </>
          )}
          <Field label={p.goal.activityShare} hint={p.goal.activityShareHint}>
            <NumberInput value={form.activityShare} onChange={set('activityShare')} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{p.macros.title}</h2>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <Field label={p.macros.macrosAs} className="col-span-2">
            <NativeSelect className="w-full" value={form.macroMode} onChange={set('macroMode')}>
              <NativeSelectOption value="perKg">{p.macros.perKg(weightUnit(units))}</NativeSelectOption>
              <NativeSelectOption value="ratio">{p.macros.ratio}</NativeSelectOption>
            </NativeSelect>
          </Field>
          {form.macroMode === 'perKg' ? (
            <>
              <Field label={p.macros.proteinPerKg(perBodyWeightUnit(units))}>
                <NumberInput value={form.proteinPerKg} onChange={set('proteinPerKg')} />
              </Field>
              <Field label={p.macros.fatPerKg(perBodyWeightUnit(units))}>
                <NumberInput value={form.fatPerKg} onChange={set('fatPerKg')} />
              </Field>
            </>
          ) : (
            <>
              <Field label={p.macros.proteinPct}>
                <NumberInput value={form.proteinPct} onChange={set('proteinPct')} />
              </Field>
              <Field label={p.macros.carbsPct}>
                <NumberInput value={form.carbsPct} onChange={set('carbsPct')} />
              </Field>
              <Field label={p.macros.fatPct}>
                <NumberInput value={form.fatPct} onChange={set('fatPct')} />
              </Field>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{p.nutrients.title}</h2>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <Field label={p.nutrients.fibre}>
            <NumberInput value={form.fibreMinG} onChange={set('fibreMinG')} />
          </Field>
          <Field label={p.nutrients.salt}>
            <NumberInput value={form.saltMaxG} onChange={set('saltMaxG')} />
          </Field>
          <Field label={p.nutrients.sugar}>
            <NumberInput value={form.sugarMaxPct} onChange={set('sugarMaxPct')} />
          </Field>
          <Field label={p.nutrients.saturatedFat}>
            <NumberInput value={form.saturatedFatMaxPct} onChange={set('saturatedFatMaxPct')} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{p.base.title}</h2>
          <CardDescription>{p.base.description}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <Field label={p.base.from}>
            <NativeSelect className="w-full" value={form.tdeeMode} onChange={set('tdeeMode')}>
              <NativeSelectOption value="formula">{p.base.formula}</NativeSelectOption>
              <NativeSelectOption value="adaptive">{p.base.adaptive}</NativeSelectOption>
            </NativeSelect>
          </Field>
          {form.tdeeMode === 'adaptive' && (
            <Field label={p.base.acceptedTdee} hint={p.base.acceptedTdeeHint}>
              <NumberInput value={form.adaptiveBaseKcal} onChange={set('adaptiveBaseKcal')} required={false} />
            </Field>
          )}
        </CardContent>
      </Card>

      {saved && <AdaptiveTdeeCard today={today} onChange={reload} />}

      <Card>
        <CardContent className="flex flex-col gap-3">
          <Field label={p.appliesFrom} hint={p.appliesFromHint}>
            <Input type="date" value={validFrom} onChange={(e) => setChosenDate(e.target.value)} required />
          </Field>
          {saved && <p className="text-sm text-muted-foreground">{p.currentFrom(formatShortDay(saved.validFrom))}</p>}
          {/* Next to Save: on a phone the top of this long form is out of sight when saving. */}
          {error && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {message && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-success">
              <CircleCheck className="size-4" aria-hidden /> {message}
            </p>
          )}
          {!chosen && <p className="text-sm text-muted-foreground">{p.chooseToSave}</p>}
          <Button type="submit" className="self-start" disabled={!chosen}>
            {t.common.save}
          </Button>
        </CardContent>
      </Card>
    </form>
  )
}

function Field(props: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`flex flex-col gap-1 text-sm ${props.className ?? ''}`}>
      <label className="flex flex-col gap-1">
        <span className="font-medium">{props.label}</span>
        {props.children}
      </label>
      {props.hint && <span className="text-xs text-muted-foreground">{props.hint}</span>}
    </div>
  )
}

function NumberInput(props: {
  value: string
  onChange: React.ChangeEventHandler<HTMLInputElement>
  required?: boolean
  'aria-label'?: string
  className?: string
}) {
  return (
    <Input
      inputMode="decimal"
      pattern="\d+([.,]\d+)?"
      value={props.value}
      onChange={props.onChange}
      required={props.required ?? true}
      aria-label={props['aria-label']}
      className={props.className}
    />
  )
}

/** The height in feet and inches (imperial): two fields, "5 ft 11 in"; the inches may stay empty. */
export function HeightFields(props: {
  feet: string
  inches: string
  onFeet: React.ChangeEventHandler<HTMLInputElement>
  onInches: React.ChangeEventHandler<HTMLInputElement>
}) {
  const t = useT().profile.body
  return (
    <div role="group" aria-label={t.height} className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{t.height}</span>
      <div className="flex items-center gap-1.5">
        <NumberInput aria-label={t.heightFt} className="w-14" value={props.feet} onChange={props.onFeet} />
        <span className="text-muted-foreground">ft</span>
        <NumberInput aria-label={t.heightIn} className="w-16" value={props.inches} onChange={props.onInches} required={false} />
        <span className="text-muted-foreground">in</span>
      </div>
    </div>
  )
}
