import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { AdaptiveTdeeCard } from './AdaptiveTdeeCard.tsx'
import { api } from './api.ts'
import { formatShortDay } from './dates.ts'
import { dailyDeficit, paceKgPerWeek, type Goal } from '../server/energy.ts'
import type { Profile, ProfileSettings, WeightInfo } from './nutrition-types.ts'
import {
  feetAndInches,
  feetAndInchesToCm,
  formatNumber,
  formatWeight,
  getUnits,
  kgToShown,
  perBodyWeightUnit,
  perKgToShown,
  shownToKg,
  shownToPerKg,
  type UnitSystem,
  useUnits,
  weightUnit,
} from './units.ts'

// The form keeps every value as typed text, in the units shown (imperial: the height in feet and inches, the goal
// weight in lb, macros in g/lb); numbers are converted when saving.
type Form = Record<keyof ProfileSettings, string> & { validFrom: string; heightFt: string; heightIn: string }

const textFields = ['sex', 'birthDate', 'goal', 'goalMode', 'macroMode', 'tdeeMode'] as const

/** The fields shown in other units with imperial: stored value → text, text → stored value. */
const converted = {
  goalWeightKg: { shown: (kg: number, units: UnitSystem) => kgToShown(kg, units), stored: shownToKg },
  proteinPerKg: { shown: perKgToShown, stored: shownToPerKg },
  fatPerKg: { shown: perKgToShown, stored: shownToPerKg },
} as const
const isConverted = (key: string): key is keyof typeof converted => key in converted

function toForm(settings: Partial<ProfileSettings>, validFrom: string, units: UnitSystem): Form {
  const form = { validFrom, heightFt: '', heightIn: '' } as Form
  for (const [key, value] of Object.entries(settings)) {
    if (key === 'validFrom') continue // a change applies from the date chosen now
    // The activity share is entered in %; with imperial some are shown converted, to 2 decimals.
    const shown =
      key === 'activityShare'
        ? Math.round(Number(value) * 100)
        : isConverted(key) && typeof value === 'number' && units === 'imperial'
          ? formatNumber(converted[key].shown(value, units), { digits: 2 })
          : value
    form[key as keyof ProfileSettings] = shown === null || shown === undefined ? '' : String(shown)
  }
  if (units === 'imperial' && typeof settings.heightCm === 'number') {
    const { feet, inches } = feetAndInches(settings.heightCm)
    Object.assign(form, { heightFt: String(feet), heightIn: String(inches) })
  }
  return form
}

/**
 * The profile to save. A converted field left as it was shown keeps its stored value (so saving in imperial doesn't
 * move 175 cm to 175.01 cm); one that was changed is converted exactly (5′ 11″ = 180.34 cm).
 */
function fromForm(form: Form, units: UnitSystem, initial?: { form: Form; profile: Partial<ProfileSettings> }) {
  const profile: Record<string, unknown> = { validFrom: form.validFrom }
  const number = (text: string) => Number(text.replace(',', '.'))
  for (const [key, value] of Object.entries(form)) {
    if (key === 'validFrom' || key === 'heightFt' || key === 'heightIn') continue
    if ((textFields as readonly string[]).includes(key)) profile[key] = value
    else if (key === 'adaptiveBaseKcal' || key === 'adaptiveActivityKcal' || key === 'goalWeightKg') profile[key] = value.trim() === '' ? null : number(value)
    else profile[key] = number(value)
    if (units === 'imperial' && isConverted(key) && typeof profile[key] === 'number') {
      const unchanged = initial && initial.form[key] === value && typeof initial.profile[key] === 'number'
      profile[key] = unchanged ? initial.profile[key] : converted[key].stored(profile[key] as number, units)
    }
  }
  if (units === 'imperial') {
    const unchanged = initial && initial.form.heightFt === form.heightFt && initial.form.heightIn === form.heightIn
    profile.heightCm = unchanged && initial.profile.heightCm !== undefined
      ? initial.profile.heightCm
      : feetAndInchesToCm(number(form.heightFt), form.heightIn.trim() ? number(form.heightIn) : 0)
  }
  profile.activityShare = Number(profile.activityShare) / 100
  return profile
}

const weightText = (kg: number, units: UnitSystem) => formatWeight(kg, units, { digits: 2 })

/**
 * What the pace means for this body weight (the 7-day average), with the server's own pace math (server/energy.ts):
 * "0.5 %" → kg a week and kcal a day, "500 kcal" → % and kg a week (lb with imperial).
 */
export function paceHint(goal: string, goalMode: string, value: string, weight: WeightInfo | null, units: UnitSystem = getUnits()) {
  const amount = Number(value.replace(',', '.'))
  const kgText = (kg: number) => weightText(kg, units)
  if (goal === 'maintain' || !(amount > 0)) return undefined
  if (!weight) return `Add a weigh-in to see this in ${weightUnit(units)} and kcal.`
  const pace = { goal, goalMode, ratePct: amount, fixedKcal: amount } as Goal
  const perWeekKg = Math.abs(paceKgPerWeek(pace, weight.kg))
  const kcalPerDay = Math.abs(dailyDeficit(pace, weight.kg))
  const verb = goal === 'cut' ? 'lose' : 'gain'
  const sign = goal === 'cut' ? 'below' : 'above'
  const first =
    goalMode === 'kcal'
      ? `= ${verb} ${kgText(perWeekKg)} a week (${((perWeekKg / weight.kg) * 100).toFixed(2)} % of ${kgText(weight.kg)})`
      : `= ${verb} ${kgText(perWeekKg)} a week, about ${Math.round(kcalPerDay)} kcal a day ${sign} your base`
  return `${first}; ${kgText(perWeekKg * (30 / 7))} a month. Based on ${kgText(weight.kg)} (7-day average).`
}

/** Body, goal, macros, nutrient targets and daily base. Saving starts a new version from the "applies from" date. */
export function ProfilePage({ today }: { today: string }) {
  const [form, setForm] = useState<Form>()
  const [saved, setSaved] = useState<Profile | null>()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [version, setVersion] = useState(0) // reloads the form after the adaptive card saved a version
  const [weight, setWeight] = useState<WeightInfo | null>(null) // for the pace hint
  const [initial, setInitial] = useState<{ form: Form; profile: Partial<ProfileSettings> }>() // as loaded
  const units = useUnits()

  useEffect(() => {
    Promise.all([api.get<Profile | null>('/api/profile'), api.get<Partial<ProfileSettings>>('/api/profile/defaults')]).then(
      ([profile, defaults]) => {
        setSaved(profile)
        // A new profile: sex and goal are chosen, not preselected (Save waits for both).
        const empty = { sex: '', goal: '', birthDate: '', heightCm: undefined } as unknown as Partial<ProfileSettings>
        const loaded = profile ?? { ...defaults, ...empty }
        const shown = toForm(loaded, today, units)
        setForm(shown)
        setInitial({ form: shown, profile: loaded })
      },
    )
  }, [today, version, units])

  useEffect(() => {
    api.get<WeightInfo | null>(`/api/weight/${today}`).then(setWeight, () => setWeight(null))
  }, [today])

  if (!form) return null

  const chosen = !!form.sex && !!form.goal
  const set = (key: keyof Form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [key]: event.target.value })

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    try {
      const profile = await api.put<Profile>('/api/profile', fromForm(form!, units, initial))
      setSaved(profile)
      setError('')
      setMessage(`Saved. Applies from ${formatShortDay(profile.validFrom)}.`)
    } catch (e) {
      setMessage('')
      setError((e as Error).message)
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Body</h2>
          <CardDescription>For the basal metabolic rate (Mifflin-St Jeor). Weight comes from your weigh-ins.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <Field label="Sex">
            <NativeSelect className="w-full" value={form.sex} onChange={set('sex')} required>
              {!form.sex && <NativeSelectOption value="">Choose…</NativeSelectOption>}
              <NativeSelectOption value="male">male</NativeSelectOption>
              <NativeSelectOption value="female">female</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field label="Birth date">
            <Input type="date" value={form.birthDate} onChange={set('birthDate')} required />
          </Field>
          {units === 'imperial' ? (
            <HeightFields feet={form.heightFt} inches={form.heightIn} onFeet={set('heightFt')} onInches={set('heightIn')} />
          ) : (
            <Field label="Height (cm)">
              <NumberInput value={form.heightCm} onChange={set('heightCm')} />
            </Field>
          )}
          <Field label="Activity level (PAL)" hint="A day without training; desk job ≈ 1.4">
            <NumberInput value={form.pal} onChange={set('pal')} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Goal</h2>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <Field label="Goal">
            <NativeSelect className="w-full" value={form.goal} onChange={set('goal')} required>
              {!form.goal && <NativeSelectOption value="">Choose…</NativeSelectOption>}
              <NativeSelectOption value="cut">lose weight</NativeSelectOption>
              <NativeSelectOption value="maintain">maintain</NativeSelectOption>
              <NativeSelectOption value="gain">gain weight</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field label={`Goal weight (${weightUnit(units)})`} hint="Optional. Today shows when you get there.">
            <NumberInput value={form.goalWeightKg ?? ''} onChange={set('goalWeightKg')} required={false} />
          </Field>
          {(form.goal === 'cut' || form.goal === 'gain') && (
            <>
              <Field label="Pace in">
                <NativeSelect className="w-full" value={form.goalMode} onChange={set('goalMode')}>
                  <NativeSelectOption value="rate">% body weight / week</NativeSelectOption>
                  <NativeSelectOption value="kcal">kcal / day</NativeSelectOption>
                </NativeSelect>
              </Field>
              {form.goalMode === 'rate' ? (
                <Field label="% body weight per week" hint={paceHint(form.goal, 'rate', form.ratePct, weight, units)}>
                  <NumberInput value={form.ratePct} onChange={set('ratePct')} />
                </Field>
              ) : (
                <Field
                  label={form.goal === 'cut' ? 'Deficit (kcal/day)' : 'Surplus (kcal/day)'}
                  hint={paceHint(form.goal, 'kcal', form.fixedKcal, weight, units)}
                >
                  <NumberInput value={form.fixedKcal} onChange={set('fixedKcal')} />
                </Field>
              )}
            </>
          )}
          <Field label="Activity kcal added (%)" hint="Share of activity kcal added to the day's target">
            <NumberInput value={form.activityShare} onChange={set('activityShare')} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Macros</h2>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <Field label="Macros as" className="col-span-2">
            <NativeSelect className="w-full" value={form.macroMode} onChange={set('macroMode')}>
              <NativeSelectOption value="perKg">g per {weightUnit(units)} body weight (carbs fill the rest)</NativeSelectOption>
              <NativeSelectOption value="ratio">% of kcal</NativeSelectOption>
            </NativeSelect>
          </Field>
          {form.macroMode === 'perKg' ? (
            <>
              <Field label={`Protein (${perBodyWeightUnit(units)})`}>
                <NumberInput value={form.proteinPerKg} onChange={set('proteinPerKg')} />
              </Field>
              <Field label={`Fat, at least (${perBodyWeightUnit(units)})`}>
                <NumberInput value={form.fatPerKg} onChange={set('fatPerKg')} />
              </Field>
            </>
          ) : (
            <>
              <Field label="Protein (%)">
                <NumberInput value={form.proteinPct} onChange={set('proteinPct')} />
              </Field>
              <Field label="Carbs (%)">
                <NumberInput value={form.carbsPct} onChange={set('carbsPct')} />
              </Field>
              <Field label="Fat (%)">
                <NumberInput value={form.fatPct} onChange={set('fatPct')} />
              </Field>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Nutrients</h2>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <Field label="Fibre, at least (g)">
            <NumberInput value={form.fibreMinG} onChange={set('fibreMinG')} />
          </Field>
          <Field label="Salt, at most (g)">
            <NumberInput value={form.saltMaxG} onChange={set('saltMaxG')} />
          </Field>
          <Field label="Sugar, at most (% kcal)">
            <NumberInput value={form.sugarMaxPct} onChange={set('sugarMaxPct')} />
          </Field>
          <Field label="Sat. fat, at most (% kcal)">
            <NumberInput value={form.saturatedFatMaxPct} onChange={set('saturatedFatMaxPct')} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Daily base</h2>
          <CardDescription>The kcal of a day without training, before the goal.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3">
          <Field label="Base from">
            <NativeSelect className="w-full" value={form.tdeeMode} onChange={set('tdeeMode')}>
              <NativeSelectOption value="formula">BMR × PAL</NativeSelectOption>
              <NativeSelectOption value="adaptive">accepted estimate</NativeSelectOption>
            </NativeSelect>
          </Field>
          {form.tdeeMode === 'adaptive' && (
            <Field label="Accepted TDEE (kcal)" hint="Your share of its usual activity comes off. Empty: BMR × PAL">
              <NumberInput value={form.adaptiveBaseKcal} onChange={set('adaptiveBaseKcal')} required={false} />
            </Field>
          )}
        </CardContent>
      </Card>

      {saved && <AdaptiveTdeeCard today={today} onChange={() => setVersion(version + 1)} />}

      <Card>
        <CardContent className="flex flex-col gap-3">
          <Field label="Applies from" hint="Days before keep the settings they had.">
            <Input type="date" value={form.validFrom} onChange={set('validFrom')} required />
          </Field>
          {saved && (
            <p className="text-sm text-muted-foreground">Current settings apply from {formatShortDay(saved.validFrom)}.</p>
          )}
          {/* Next to Save: on a phone the top of this long form is out of sight when saving. */}
          {error && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {message && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-primary">
              <CircleCheck className="size-4" aria-hidden /> {message}
            </p>
          )}
          {!chosen && <p className="text-sm text-muted-foreground">Choose your sex and goal to save.</p>}
          <Button type="submit" className="self-start" disabled={!chosen}>
            Save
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
  return (
    <div role="group" aria-label="Height" className="flex flex-col gap-1 text-sm">
      <span className="font-medium">Height</span>
      <div className="flex items-center gap-1.5">
        <NumberInput aria-label="Height (ft)" className="w-14" value={props.feet} onChange={props.onFeet} />
        <span className="text-muted-foreground">ft</span>
        <NumberInput aria-label="Height (in)" className="w-16" value={props.inches} onChange={props.onInches} required={false} />
        <span className="text-muted-foreground">in</span>
      </div>
    </div>
  )
}
