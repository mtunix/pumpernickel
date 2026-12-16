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

// The form keeps every value as typed text; numbers are converted when saving.
type Form = Record<keyof ProfileSettings, string> & { validFrom: string }

const textFields = ['sex', 'birthDate', 'goal', 'goalMode', 'macroMode', 'tdeeMode'] as const

function toForm(settings: Partial<ProfileSettings>, validFrom: string): Form {
  const form = { validFrom } as Form
  for (const [key, value] of Object.entries(settings)) {
    if (key === 'validFrom') continue // a change applies from the date chosen now
    // The activity share is entered in %.
    const shown = key === 'activityShare' ? Math.round(Number(value) * 100) : value
    form[key as keyof ProfileSettings] = shown === null || shown === undefined ? '' : String(shown)
  }
  return form
}

function fromForm(form: Form) {
  const profile: Record<string, unknown> = { validFrom: form.validFrom }
  for (const [key, value] of Object.entries(form)) {
    if (key === 'validFrom') continue
    if ((textFields as readonly string[]).includes(key)) profile[key] = value
    else if (key === 'adaptiveBaseKcal' || key === 'adaptiveActivityKcal' || key === 'goalWeightKg') profile[key] = value.trim() === '' ? null : Number(value.replace(',', '.'))
    else profile[key] = Number(value.replace(',', '.'))
  }
  profile.activityShare = Number(profile.activityShare) / 100
  return profile
}

const kgText = (kg: number) => `${kg.toFixed(2).replace(/\.?0+$/, '')} kg`

/**
 * What the pace means for this body weight (the 7-day average), with the server's own pace math (server/energy.ts):
 * "0.5 %" → kg a week and kcal a day, "500 kcal" → % and kg a week.
 */
export function paceHint(goal: string, goalMode: string, value: string, weight: WeightInfo | null) {
  const amount = Number(value.replace(',', '.'))
  if (goal === 'maintain' || !(amount > 0)) return undefined
  if (!weight) return 'Add a weigh-in to see this in kg and kcal.'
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

  useEffect(() => {
    Promise.all([api.get<Profile | null>('/api/profile'), api.get<Partial<ProfileSettings>>('/api/profile/defaults')]).then(
      ([profile, defaults]) => {
        setSaved(profile)
        // A new profile: sex and goal are chosen, not preselected (Save waits for both).
        const empty = { sex: '', goal: '', birthDate: '', heightCm: undefined } as unknown as Partial<ProfileSettings>
        setForm(toForm(profile ?? { ...defaults, ...empty }, today))
      },
    )
  }, [today, version])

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
      const profile = await api.put<Profile>('/api/profile', fromForm(form!))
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
          <Field label="Height (cm)">
            <NumberInput value={form.heightCm} onChange={set('heightCm')} />
          </Field>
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
          <Field label="Goal weight (kg)" hint="Optional. Today shows when you get there.">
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
                <Field label="% body weight per week" hint={paceHint(form.goal, 'rate', form.ratePct, weight)}>
                  <NumberInput value={form.ratePct} onChange={set('ratePct')} />
                </Field>
              ) : (
                <Field
                  label={form.goal === 'cut' ? 'Deficit (kcal/day)' : 'Surplus (kcal/day)'}
                  hint={paceHint(form.goal, 'kcal', form.fixedKcal, weight)}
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
              <NativeSelectOption value="perKg">g per kg body weight (carbs fill the rest)</NativeSelectOption>
              <NativeSelectOption value="ratio">% of kcal</NativeSelectOption>
            </NativeSelect>
          </Field>
          {form.macroMode === 'perKg' ? (
            <>
              <Field label="Protein (g/kg)">
                <NumberInput value={form.proteinPerKg} onChange={set('proteinPerKg')} />
              </Field>
              <Field label="Fat, at least (g/kg)">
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

function NumberInput(props: { value: string; onChange: React.ChangeEventHandler<HTMLInputElement>; required?: boolean }) {
  return (
    <Input
      inputMode="decimal"
      pattern="\d+([.,]\d+)?"
      value={props.value}
      onChange={props.onChange}
      required={props.required ?? true}
    />
  )
}
