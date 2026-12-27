import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { AdaptiveTdeeCard } from '../energy/AdaptiveTdeeCard.tsx'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { withoutSent } from '../common/unsaved.ts'
import { NotLoaded } from '../common/NotLoaded.tsx'
import { formatShortDayOrDate } from '../common/dates.ts'
import { keptOfPerson } from '../common/person.ts'
import { getT, useT } from '../i18n/index.ts'
import { dailyDeficit, paceKgPerWeek, type Goal } from '../../shared/energy.ts'
import { versionOn } from '../../shared/profile.ts'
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

/** The fields changed and not saved yet, in the units they were typed in. */
type Typed = { units: UnitSystem; fields: Partial<Form> }

const withoutSaved = (typed: Typed | undefined, saved: Form | undefined): Typed | undefined => typed && { ...typed, fields: withoutSent(typed.fields, saved) }

// What is typed and not saved yet, and the date chosen for it, for a page left by the bottom bar: it is there again on
// the way back, and still unsaved. Only the fields changed, so a version saved elsewhere meanwhile shows in all others.
let unsavedHere: { typed?: Typed; chosenDate?: string } = {}
keptOfPerson(() => (unsavedHere = {}))

/**
 * Body, goal, macros, nutrient limits and daily base: one form in one card, with one Save. Its bar ends the card and
 * stays in view while something isn't saved (styles.css, .save-bar). It shows the version in force on the "applies
 * from" date, with what is typed over it, and saving starts a new version from that date: so no setting of another
 * version is ever saved along unseen. The adaptive estimate, which applies at once, is a card of its own below.
 */
export function ProfilePage({ today }: { today: string }) {
  const { data: versions, failed, error, clearError, save, reload } = usePageData<Profile[]>('/api/profile/versions')
  const [chosenDate, setChosenDate] = useState(unsavedHere.chosenDate)
  const validFrom = chosenDate ?? today
  // The version in force from validFrom ('' while a date is being typed: today): null before the profile was filled in
  // (then the form starts from the defaults).
  const saved = versions && (versionOn(versions, validFrom || today) ?? null)
  const defaults = usePageData<Partial<ProfileSettings>>(saved === null ? '/api/profile/defaults' : null)
  // Over what is loaded: reading it again (after a sync, or once the adaptive card saved a version) never undoes what is
  // typed, and the other fields follow it.
  const [typed, setTyped] = useState(unsavedHere.typed)
  const [sent, setSent] = useState<Form>() // saved so, and not read again since
  const [savedFrom, setSavedFrom] = useState('') // the date the last save applies from, until something is changed
  const weight = usePageData<WeightInfo | null>(`/api/weight/${today}`).data ?? null // for the pace hint
  const units = useUnits()
  const t = useT()
  const p = t.profile

  // Read again after a save: the page shows the version in force today (another one, when another date was saved), so
  // what was saved goes. What was typed since it was sent isn't saved yet: it stays.
  useEffect(() => {
    if (!sent) return
    setSent(undefined)
    setTyped((typed) => withoutSaved(typed, sent))
  }, [versions])
  useEffect(() => {
    unsavedHere = { typed: withoutSaved(typed, sent), chosenDate }
  }, [typed, sent, chosenDate])

  if (failed || defaults.failed) return <NotLoaded onRetry={failed ? reload : defaults.reload} />
  if (saved === undefined || (!saved && !defaults.data)) return null

  // A new profile: sex and goal are chosen, not preselected (Save waits for both).
  const empty = { sex: '', goal: '', birthDate: '', heightCm: undefined } as unknown as Partial<ProfileSettings>
  const profile = saved ?? { ...defaults.data, ...empty }
  const initial = toForm(profile, units)
  const typedFields: Partial<Form> = typed?.units === units ? typed.fields : {}
  const form: Form = { ...initial, ...typedFields }
  const pace = paceHint(form.goal, form.goalMode, form.goalMode === 'rate' ? form.ratePct : form.fixedKcal, weight, units)

  const chosen = !!form.sex && !!form.goal
  const stored = sent ?? initial
  const changed = (Object.keys(typedFields) as (keyof Form)[]).some((key) => form[key] !== (stored[key] ?? ''))
  const unsaved = changed || validFrom !== today
  // The next version planned for after today, unless the form shows it.
  const later = versions?.find((version) => version.validFrom > today && version.validFrom > validFrom && version !== saved)
  const set = (key: keyof Form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { value } = event.target
    const { [key]: _, ...others } = typedFields
    // typed back to what is saved, it is no change: the field follows a version saved elsewhere again
    setTyped({ units, fields: !sent && value === initial[key] ? others : { ...typedFields, [key]: value } })
    setSavedFrom('')
    clearError()
  }

  function discard() {
    setTyped(sent && { units, fields: sent }) // (saved and not read again yet: back to that)
    setChosenDate(undefined)
    setSavedFrom('')
    clearError()
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const done = await save(api.put<Profile>('/api/profile', fromForm(form, validFrom, units, { form: initial, profile })))
    setSavedFrom(done ? validFrom : '')
    if (!done) return
    unsavedHere = { typed: withoutSaved(unsavedHere.typed, form) } // (also when the page was left before the answer)
    setSent(form)
    setChosenDate(undefined)
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} aria-label={t.app.morePages.profile}>
        <Card className="gap-0 overflow-clip py-0">
          <Section title={p.body.title} description={p.body.description}>
            <Field label={p.body.sex}>
              <NativeSelect className="w-full" value={form.sex} onChange={set('sex')} required>
                {!form.sex && <NativeSelectOption value="">{p.body.choose}</NativeSelectOption>}
                <NativeSelectOption value="male">{p.body.male}</NativeSelectOption>
                <NativeSelectOption value="female">{p.body.female}</NativeSelectOption>
              </NativeSelect>
            </Field>
            <Field label={p.body.birthDate}>
              <Input type="date" value={form.birthDate} max={today} onChange={set('birthDate')} required />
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
          </Section>

          <Section title={p.goal.title}>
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
                  <Field label={p.goal.ratePct}>
                    <NumberInput value={form.ratePct} onChange={set('ratePct')} />
                  </Field>
                ) : (
                  <Field label={form.goal === 'cut' ? p.goal.deficit : p.goal.surplus}>
                    <NumberInput value={form.fixedKcal} onChange={set('fixedKcal')} />
                  </Field>
                )}
                {pace && <p className="col-span-2 text-xs text-muted-foreground">{pace}</p>}
              </>
            )}
          </Section>

          <Section title={p.macros.title}>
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
          </Section>

          <Section title={p.nutrients.title}>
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
          </Section>

          <Section title={p.base.title} description={p.base.description}>
            <Field label={p.base.from} className="col-span-2">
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
            <Field label={p.base.activityShare} hint={p.base.activityShareHint}>
              <NumberInput value={form.activityShare} onChange={set('activityShare')} />
            </Field>
          </Section>

          <div className="save-bar flex flex-col gap-2 bg-card px-4 py-3" data-unsaved={unsaved || undefined}>
            {error && (
              <Alert variant="destructive">
                <CircleAlert />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <div className="flex flex-col gap-1">
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="font-medium">{p.appliesFrom}</span>
                <Input
                  type="date"
                  className="w-auto"
                  value={validFrom}
                  onChange={(e) => {
                    setChosenDate(e.target.value)
                    setSavedFrom('')
                  }}
                  required
                />
              </label>
              <p className="save-bar-hint text-xs text-muted-foreground">
                {p.appliesFromHint} {later && p.laterFrom(formatShortDayOrDate(later.validFrom, today))}
              </p>
            </div>
            <div className="flex min-h-9 flex-wrap items-center justify-end gap-2">
              <div className="flex-1 text-sm">
                {savedFrom && !changed && (
                  <p role="status" className="flex items-center gap-1.5 text-success">
                    <CircleCheck className="size-4 shrink-0" aria-hidden /> {p.savedFrom(formatShortDayOrDate(savedFrom, today))}
                  </p>
                )}
                {!chosen ? (
                  <p className="text-muted-foreground">{p.chooseToSave}</p>
                ) : unsaved || !saved ? (
                  <p className="font-medium">{p.unsaved}</p>
                ) : (
                  // (just saved: only once read again, and when another version is in force)
                  !sent &&
                  saved.validFrom !== savedFrom && <p className="text-muted-foreground">{p.currentFrom(formatShortDayOrDate(saved.validFrom, today))}</p>
                )}
              </div>
              {unsaved && (
                <Button type="button" variant="ghost" size="lg" onClick={discard}>
                  {p.discard}
                </Button>
              )}
              <Button type="submit" size="lg" className="px-4" disabled={!chosen || !unsaved}>
                {t.common.save}
              </Button>
            </div>
          </div>
        </Card>
      </form>

      {saved && <AdaptiveTdeeCard today={today} onChange={reload} />}
    </div>
  )
}

/** A part of the form: a title, a line on it and its fields, two next to each other. */
function Section(props: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b p-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-base font-semibold">{props.title}</h2>
        {props.description && <p className="text-sm text-muted-foreground">{props.description}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">{props.children}</div>
    </section>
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
