// The Plan page's holidays (PlanPage.tsx): the list of them with "New holiday" (HolidaysCard), and the one shown over
// its week (HolidayCard: its dates, note, what there is (HolidayEquipment.tsx) and the exercises it keeps apart).
import { useId, useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import type { Exercise, Holiday } from '../types.ts'
import { addDays, formatShortDate } from '../../common/dates.ts'
import { getLocale, useT } from '../../i18n/index.ts'
import { useDraft } from '../../common/use-draft.ts'
import { type Equipment, equipmentIn, equipmentText } from '../../../shared/training/starter/equipment.ts'
import { holidayOn } from '../../../shared/training/holidays.ts'
import { DateInput, dateOr } from './DateInput.tsx'
import { planRange } from './plan-dates.ts'

/** A holiday's dates and note, as sent (POST, and PUT: the whole holiday but its equipment, which stays). */
export type HolidayDates = { startsOn: string; endsOn: string; note: string }

/**
 * The holidays, the latest first, the one on today marked: a tap shows one (its week in the editor, HolidayCard over
 * it). "New holiday" adds one as a copy of the usual plan of its first day.
 */
export function HolidaysCard(props: {
  holidays: Holiday[]
  shownId: number | undefined
  today: string
  onShow: (id: number) => void
  onAdd: (holiday: HolidayDates) => void
}) {
  const { today } = props
  const t = useT().plan.holidays
  return (
    <Card role="region" aria-label={t.label}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.label}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      {props.holidays.length > 0 && (
        <CardContent>
          <ul className="flex flex-col gap-1">
            {[...props.holidays].reverse().map((holiday) => (
              <li key={holiday.id}>
                <Button
                  variant={holiday.id === props.shownId ? 'secondary' : 'ghost'}
                  aria-pressed={holiday.id === props.shownId}
                  className="h-auto min-h-11 w-full justify-between gap-2 py-2 text-left whitespace-normal"
                  onClick={() => props.onShow(holiday.id)}
                >
                  <span>
                    {planRange(holiday, today)}
                    {holiday.note && ` · ${holiday.note}`}
                  </span>
                  {holidayOn([holiday], today) && <Badge>{t.now}</Badge>}
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
      <CardFooter className="border-t bg-muted/50 py-3">
        <NewHolidayButton today={today} onAdd={props.onAdd} />
      </CardFooter>
    </Card>
  )
}

/** Two weeks of days: a new holiday's unless changed. */
const twoWeeks = 13

/** From today for two weeks unless changed: the end follows the start until the end is changed itself. */
function NewHolidayButton(props: { today: string; onAdd: (holiday: HolidayDates) => void }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [startsOn, setStartsOn] = useState(props.today)
  const [endsOn, setEndsOn] = useState(addDays(props.today, twoWeeks))
  const [endFollows, setEndFollows] = useState(true)
  const [note, setNote] = useState('')

  function changeStart(value: string) {
    setStartsOn(value)
    if (value && endFollows) setEndsOn(addDays(value, twoWeeks)) // (none while the start is cleared)
  }

  function changeEnd(value: string) {
    setEndsOn(value)
    setEndFollows(false)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!open) return // (tapped again while the dialog fades out)
    setOpen(false)
    props.onAdd({ startsOn, endsOn, note: note.trim() })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(open) => {
        setOpen(open)
        if (open) {
          setStartsOn(props.today)
          setEndsOn(addDays(props.today, twoWeeks))
          setEndFollows(true)
          setNote('')
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="outline">
          <Plus /> {t.plan.holidays.newHoliday}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form onSubmit={submit} className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>{t.plan.holidays.newHoliday}</AlertDialogTitle>
            <AlertDialogDescription>{startsOn && t.plan.holidays.newText(formatShortDate(startsOn))}</AlertDialogDescription>
          </AlertDialogHeader>
          <HolidayDatesFields
            startsOn={startsOn}
            endsOn={endsOn}
            labels={{ startsOn: t.plan.holidays.newStartsOn, endsOn: t.plan.holidays.newEndsOn }}
            onStartsOn={changeStart}
            onEndsOn={changeEnd}
          />
          <Input aria-label={t.plan.holidays.newNote} placeholder={t.plan.holidays.notePlaceholder} value={note} onChange={(e) => setNote(e.target.value)} />
          <AlertDialogFooter>
            <AlertDialogCancel type="button">{t.common.cancel}</AlertDialogCancel>
            <Button type="submit" disabled={!startsOn || !endsOn || endsOn < startsOn}>
              <Plus /> {t.plan.holidays.add}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** A holiday's first and last day, "From … To …". */
function HolidayDatesFields(props: {
  startsOn: string
  endsOn: string
  labels: { startsOn: string; endsOn: string }
  onStartsOn: (value: string) => void
  onEndsOn: (value: string) => void
  onLeave?: () => void // given: each date saves itself (DateInput)
}) {
  const t = useT().plan.holidays
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="w-12">{t.from}</span>
        <DateInput label={props.labels.startsOn} value={props.startsOn} onChange={props.onStartsOn} onLeave={props.onLeave} required />
      </label>
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="w-12">{t.to}</span>
        <DateInput label={props.labels.endsOn} min={props.startsOn} value={props.endsOn} onChange={props.onEndsOn} onLeave={props.onLeave} required />
      </label>
    </div>
  )
}

/** What there is on a holiday as a text: 'usual' for null (what you usually have). */
const equipmentKey = (list: Equipment[] | null) => (list ? equipmentText(list) : 'usual')
const equipmentOf = (key: string) => (key === 'usual' ? null : equipmentIn(key))

/**
 * The holiday shown, over its week: its dates and note (any dates, past ones too) and the exercises it keeps apart
 * (also those no longer in its week, archived ones too: each switched here; "Keep apart" adds one of its week). One
 * that has ended keeps its week as it was, as ended plans do, but these still change (dates picked wrong, a holiday
 * added afterwards); Delete only while it has not ended.
 */
export function HolidayCard(props: {
  holiday: Holiday
  /** What it keeps apart as shown: holiday.apart with a switch's change at once, before the server has it */
  apart: number[]
  /** The exercises of its week */
  planned: number[]
  exercises: Exercise[]
  today: string
  ended: boolean
  onSave: (changed: HolidayDates & { equipment?: Equipment[] | null }) => Promise<boolean> // false: refused
  onKeepApart: (exerciseId: number, apart: boolean) => void
  onDelete: () => void
  /** What there is and what of its week to swap (HolidayEquipment), once its week is read; not on one that has ended */
  children?: (there: Equipment[] | null, onThere: (equipment: Equipment[] | null) => void) => React.ReactNode
}) {
  const { holiday, today } = props
  const t = useT()
  const th = t.plan.holiday
  const keptApartId = useId()
  const saved = { startsOn: holiday.startsOn, endsOn: holiday.endsOn, note: holiday.note, equipment: equipmentKey(holiday.equipment ?? null) }
  const { values, field, change, set, leave } = useDraft(saved, save, {
    tidy: (row, saved) => ({
      ...row,
      startsOn: dateOr(row.startsOn, saved.startsOn),
      endsOn: dateOr(row.endsOn, saved.endsOn),
      note: row.note.trim(),
    }),
  })
  const there = useMemo(() => equipmentOf(values.equipment), [values.equipment]) // (the same list until it changes)
  const state = props.ended ? 'ended' : holidayOn([holiday], today) ? 'now' : 'upcoming'
  const nameOf = (id: number) => props.exercises.find((exercise) => exercise.id === id)?.name ?? ''
  // Those it keeps apart and those just switched off (until it is read again), by name; the exercises not read yet: none.
  const listed = [...new Set([...holiday.apart, ...props.apart])]
    .map((id) => ({ id, name: nameOf(id) }))
    .filter(({ name }) => name)
    .sort((a, b) => a.name.localeCompare(b.name, getLocale(), { sensitivity: 'base' }))
  const toKeepApart = props.exercises.filter((exercise) => props.planned.includes(exercise.id) && !props.apart.includes(exercise.id))

  /** The whole holiday; its equipment only when that is another one (left out, it stays). */
  function save({ equipment, ...dates }: typeof saved) {
    return props.onSave(equipment === saved.equipment ? dates : { ...dates, equipment: equipmentOf(equipment) })
  }

  return (
    <Card role="region" aria-label={th.label}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{th.title(planRange(holiday, today))}</h2>
        <CardDescription>{props.ended ? th.ended : th.description}</CardDescription>
        <CardAction>
          <Badge variant={state === 'now' ? 'default' : 'outline'}>{state === 'now' ? t.plan.holidays.now : t.plan.plans[state]}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <HolidayDatesFields
          startsOn={values.startsOn}
          endsOn={values.endsOn}
          labels={{ startsOn: th.startsOn, endsOn: th.endsOn }}
          onStartsOn={(startsOn) => change({ startsOn })}
          onEndsOn={(endsOn) => change({ endsOn })}
          onLeave={leave}
        />
        <Input aria-label={th.note} placeholder={t.plan.holidays.notePlaceholder} {...field('note')} />
        {props.children?.(there, (equipment) => set({ equipment: equipmentKey(equipment) }))}
        {(listed.length > 0 || toKeepApart.length > 0) && (
          <div className="flex flex-col gap-2">
            <h3 id={keptApartId} className="text-sm font-medium">
              {th.keptApart}
            </h3>
            {listed.length > 0 && (
              <ul aria-labelledby={keptApartId} className="flex flex-col gap-2">
                {listed.map(({ id, name }) => (
                  <li key={id} className="flex items-center gap-2 text-sm">
                    <Switch id={`${keptApartId}-${id}`} checked={props.apart.includes(id)} onCheckedChange={(on) => props.onKeepApart(id, on)} />
                    <label htmlFor={`${keptApartId}-${id}`}>{name}</label>
                  </li>
                ))}
              </ul>
            )}
            {toKeepApart.length > 0 && <KeepApartForm exercises={toKeepApart} onKeepApart={(id) => props.onKeepApart(id, true)} />}
          </div>
        )}
      </CardContent>
      {!props.ended && (
        <CardFooter className="border-t bg-muted/50 py-3">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" className="ml-auto text-muted-foreground">
                <Trash2 /> {th.deleteHoliday}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{th.deleteTitle}</AlertDialogTitle>
                <AlertDialogDescription>{th.deleteText}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={props.onDelete}>
                  {t.common.delete}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardFooter>
      )}
    </Card>
  )
}

/** One more of its week to keep apart, picked as a day's exercise to add is (PlanEntryFields.tsx, AddEntryForm). */
function KeepApartForm(props: { exercises: Exercise[]; onKeepApart: (exerciseId: number) => void }) {
  const th = useT().plan.holiday
  const [exerciseId, setExerciseId] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    props.onKeepApart(Number(exerciseId))
    setExerciseId('')
  }

  return (
    <form className="flex w-full gap-2" onSubmit={submit}>
      <NativeSelect className="flex-1 bg-background" aria-label={th.toKeepApart} value={exerciseId} onChange={(e) => setExerciseId(e.target.value)} required>
        <NativeSelectOption value="">{th.keepApartPlaceholder}</NativeSelectOption>
        {props.exercises.map((exercise) => (
          <NativeSelectOption key={exercise.id} value={exercise.id}>
            {exercise.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button type="submit" variant="outline">
        <Plus /> {th.keepApart}
      </Button>
    </form>
  )
}
