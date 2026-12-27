import { Fragment, useEffect, useRef, useState } from 'react'
import { Flag, Pencil, Plus, Trash2, Trophy } from 'lucide-react'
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
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { api } from '../common/api.ts'
import { useFocusWhenRowGoes, useRowForm } from '../common/focus.ts'
import { usePageData } from '../common/page-data.ts'
import { useBusy } from '../common/use-busy.ts'
import { percentOfBody } from './progression.ts'
import { fieldText, loadText, parseAmount, parseKg, recordGain, setLabel, settingText } from './sets.ts'
import { formatShortDayOrDate } from '../common/dates.ts'
import { useT } from '../i18n/index.ts'
import { formatNumber, useUnits, weightUnit } from '../common/units.ts'
import type { Exercise, ExerciseRecord, Milestone } from './types.ts'
import { type Band, bandOrderOf } from '../../shared/training/bands.ts'
import { climbRecords, type DatedClimbs, type Gym } from '../../shared/training/climbs.ts'
import { colourLabel, swatchFills } from './gyms.ts'
import { Swatch } from './Swatch.tsx'

/** Records shown before "Show all". */
const shownRecords = 6

/** No bands (yet, or offline and never loaded): the same list each time. */
const noBands: Band[] = []

/** "24 Nov", with the year when it isn't this year's: "28 May 2025" (common/dates.ts). */
const formatDate = formatShortDayOrDate

/**
 * Personal records (each exercise's best set, from logged sets and milestones) and the milestones themselves, which are
 * added here: a set reached (e.g. a max from before the app) or just a note.
 */
export function RecordsCard({ exercises, today }: { exercises: Exercise[]; today: string }) {
  const recordsRead = usePageData<ExerciseRecord[]>('/api/records')
  const milestonesRead = usePageData<Milestone[]>('/api/milestones')
  const bands = usePageData<Band[]>('/api/bands').data ?? noBands // archived ones too: the records done with them name them
  const climbs = usePageData<DatedClimbs[]>('/api/climbs').data ?? []
  const gyms = usePageData<Gym[]>('/api/gyms').data ?? []
  const boulders = gyms.map((gym) => ({ gym, records: climbRecords(climbs, gym) })).filter(({ records }) => records.send)
  const records = recordsRead.data
  const milestones = milestonesRead.data
  const { editing, open, close, list, addButton } = useRowForm<Milestone>()
  const milestoneGoes = useFocusWhenRowGoes(list, () => addButton.current)
  const [showAll, setShowAll] = useState(false)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const units = useUnits()
  const t = useT()

  function reload() {
    recordsRead.reload()
    milestonesRead.reload()
  }

  const exercise = (id: number | null) => exercises.find((e) => e.id === id)
  const measureOf = (id: number | null) => exercise(id)?.measure ?? 'reps'

  async function save(milestone: Omit<Milestone, 'id'>) {
    try {
      if (editing === 'new') await api.post('/api/milestones', milestone)
      else if (editing) await api.put(`/api/milestones/${editing.id}`, milestone)
      setError('')
      close()
      reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function remove(id: number) {
    milestoneGoes(id)
    try {
      await api.delete(`/api/milestones/${id}`)
      setError('')
      reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const listed = showAll ? records : records?.slice(0, shownRecords)

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.records.title}</h2>
        <CardDescription>{t.records.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {records?.length === 0 && boulders.length === 0 && <p className="text-muted-foreground">{t.records.noneYet(weightUnit(units))}</p>}
        {listed && listed.length > 0 && (
          <ul aria-label={t.records.listLabel} className="flex flex-col">
            {listed.map((record) => {
              const best = record.steps.at(-1)!
              const before = record.steps.at(-2)
              const measure = measureOf(record.exerciseId)
              const percent = exercise(record.exerciseId)?.bodyweight ? percentOfBody(best.weightKg, best.bodyKg) : null
              const setting = exercise(record.exerciseId)?.setting ?? null
              const order = bandOrderOf(exercise(record.exerciseId))
              return (
                <li key={record.exerciseId} aria-label={record.name} className="flex items-start gap-2 border-t py-2 first:border-t-0 first:pt-0">
                  <Trophy aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{record.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatDate(best.date, today)}
                      {before && ` · ${t.records.since(recordGain(best, before, measure, setting, units, bands, order), formatDate(before.date, today))}`}
                    </div>
                  </div>
                  <span className="flex shrink-0 flex-col items-end">
                    <span className="font-semibold tabular-nums">{setLabel(best, measure, units, bands, order === 'least help first')}</span>
                    {percent !== null && (
                      <span className="text-xs text-muted-foreground tabular-nums">{t.records.percentOfBody(formatNumber(percent, { digits: 0 }))}</span>
                    )}
                    {settingText(best.setting, setting) && (
                      <span className="text-xs text-muted-foreground tabular-nums">{settingText(best.setting, setting)}</span>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {records && records.length > shownRecords && (
          <Button variant="ghost" size="sm" className="self-center text-muted-foreground" onClick={() => setShowAll(!showAll)}>
            {showAll ? t.records.showFewer : t.records.showAll(records.length)}
          </Button>
        )}

        {boulders.length > 0 && (
          <div className="flex flex-col gap-2 border-t pt-4">
            <h3 className="font-heading text-sm font-semibold">{t.records.boulders}</h3>
            <ul aria-label={t.records.boulders} className="flex flex-col">
              {boulders.map(({ gym, records: { flash, send } }) => (
                <li key={gym.id} aria-label={gym.name} className="border-t py-2 text-sm first:border-t-0 first:pt-0">
                  <div className="font-medium">{gym.name}</div>
                  <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1">
                    {(
                      [
                        ['flashes', flash],
                        ['sends', send],
                      ] as const
                    ).map(
                      ([kind, record]) =>
                        record && (
                          <Fragment key={kind}>
                            <span className="text-xs text-muted-foreground">{t.training.climbs.kinds[kind]}</span>
                            <span className="flex min-w-0 items-center gap-2">
                              <Swatch fill={swatchFills[record.colour.swatch]} />
                              <span className="truncate font-semibold">{colourLabel(record.colour, gym.colours)}</span>
                            </span>
                            <span className="text-xs text-muted-foreground">{formatDate(record.date, today)}</span>
                          </Fragment>
                        ),
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-between border-t pt-4">
          <h3 className="font-heading text-sm font-semibold">{t.records.milestones}</h3>
          {editing !== 'new' && (
            <Button ref={addButton} variant="outline" size="sm" onClick={() => open('new')}>
              <Plus /> {t.records.addMilestone}
            </Button>
          )}
        </div>
        {editing === 'new' && (
          <MilestoneForm exercises={exercises} today={today} busy={busy} onSave={(milestone) => run(() => save(milestone))} onCancel={close} />
        )}
        {milestones?.length === 0 && editing !== 'new' && <p className="text-sm text-muted-foreground">{t.records.milestonesEmpty}</p>}
        {milestones && milestones.length > 0 && (
          <ul ref={list} aria-label={t.records.milestones} className="flex flex-col">
            {milestones.map((milestone) =>
              editing !== 'new' && editing?.id === milestone.id ? (
                <li key={milestone.id} className="border-t py-2 first:border-t-0">
                  <MilestoneForm
                    exercises={exercises}
                    today={today}
                    milestone={milestone}
                    busy={busy}
                    onSave={(milestone) => run(() => save(milestone))}
                    onCancel={close}
                  />
                </li>
              ) : (
                <MilestoneRow
                  key={milestone.id}
                  milestone={milestone}
                  exerciseName={exercise(milestone.exerciseId)?.name}
                  measure={measureOf(milestone.exerciseId)}
                  today={today}
                  onEdit={() => open(milestone)}
                  onDelete={() => remove(milestone.id)}
                />
              ),
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function MilestoneRow({
  milestone,
  exerciseName,
  measure,
  today,
  onEdit,
  onDelete,
}: {
  milestone: Milestone
  exerciseName: string | undefined
  measure: Exercise['measure']
  today: string
  onEdit: () => void
  onDelete: () => void
}) {
  const units = useUnits()
  const t = useT()
  const value = milestone.reps !== null || milestone.weightKg !== null ? setLabel(milestone, measure, units) : ''
  const title = exerciseName ?? milestone.note
  return (
    <li aria-label={t.records.rowLabel(title, formatDate(milestone.date, today))} className="flex items-start gap-2 border-t py-2 first:border-t-0 first:pt-0">
      <Flag aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="font-medium">
          {title}
          {value && <span className="ml-2 tabular-nums">{value}</span>}
        </div>
        <div className="text-xs text-muted-foreground">
          {formatDate(milestone.date, today)}
          {exerciseName && milestone.note && ` · ${milestone.note}`}
        </div>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        className="-my-1 text-muted-foreground"
        aria-label={t.records.edit(title)}
        data-edit={milestone.id}
        onClick={onEdit}
      >
        <Pencil />
      </Button>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="-my-1 text-muted-foreground" aria-label={t.records.delete(title)} data-goes={milestone.id}>
            <Trash2 />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.records.deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.records.deleteText(title, value, formatDate(milestone.date, today))}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.records.keep}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={onDelete}>
              {t.common.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  )
}

function MilestoneForm({
  exercises,
  today,
  milestone,
  busy,
  onSave,
  onCancel,
}: {
  exercises: Exercise[]
  today: string
  milestone?: Milestone // unset: a new one
  busy: boolean // being sent
  onSave: (milestone: Omit<Milestone, 'id'>) => void
  onCancel: () => void
}) {
  const [date, setDate] = useState(milestone?.date ?? today)
  const [exerciseId, setExerciseId] = useState(milestone?.exerciseId ? String(milestone.exerciseId) : '')
  const [reps, setReps] = useState(fieldText(milestone?.reps ?? null))
  const units = useUnits()
  const t = useT()
  const unit = weightUnit(units)
  const [kg, setKg] = useState(loadText(milestone?.weightKg ?? null, units))
  const [note, setNote] = useState(milestone?.note ?? '')
  const chosen = exercises.find((exercise) => String(exercise.id) === exerciseId)
  const seconds = chosen?.measure === 'seconds'
  // Archived exercises only when the milestone already is about one.
  const choices = exercises.filter((exercise) => !exercise.archived || exercise.id === milestone?.exerciseId)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => form.current?.focus(), []) // (the form itself, so no keyboard covers it)
  const valid = date && (chosen ? parseAmount(reps) !== undefined && parseKg(kg, units) !== undefined : note.trim())

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!valid) return
    onSave({
      date,
      exerciseId: chosen?.id ?? null,
      reps: chosen ? (parseAmount(reps) ?? null) : null,
      weightKg: chosen ? (parseKg(kg, units, milestone?.weightKg) ?? null) : null,
      note: note.trim(),
    })
  }

  const field = 'h-9 bg-background tabular-nums'
  return (
    <form
      ref={form}
      tabIndex={-1}
      aria-label={milestone ? t.records.form.edit : t.records.form.new}
      className="flex flex-col gap-2 rounded-lg bg-muted p-3 outline-none"
      onSubmit={submit}
    >
      <div className="flex gap-2">
        <Input type="date" aria-label={t.common.date} className={`${field} w-40`} value={date} max={today} onChange={(e) => setDate(e.target.value)} required />
        <NativeSelect
          className="flex-1 rounded-lg bg-background"
          aria-label={t.records.form.exercise}
          value={exerciseId}
          onChange={(e) => setExerciseId(e.target.value)}
        >
          <NativeSelectOption value="">{t.records.form.noExercise}</NativeSelectOption>
          {choices.map((exercise) => (
            <NativeSelectOption key={exercise.id} value={exercise.id}>
              {exercise.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {chosen && (
        <div className="flex items-center gap-2 text-sm">
          <Input
            inputMode="numeric"
            autoComplete="off"
            aria-label={seconds ? t.records.form.seconds : t.records.form.reps}
            aria-invalid={parseAmount(reps) === undefined}
            className={`${field} w-16 text-center`}
            value={reps}
            onChange={(e) => setReps(e.target.value)}
          />
          <span className="w-7 text-xs text-muted-foreground">{seconds ? t.records.form.secondsUnit : t.records.form.repsUnit}</span>
          <Input
            inputMode="decimal"
            autoComplete="off"
            aria-label={unit}
            aria-invalid={parseKg(kg, units) === undefined}
            className={`${field} w-16 text-center`}
            value={kg}
            onChange={(e) => setKg(e.target.value)}
          />
          <span className="text-xs text-muted-foreground">{unit}</span>
        </div>
      )}
      <Input
        aria-label={t.common.note}
        autoComplete="off"
        className={field}
        placeholder={chosen ? t.records.form.notePlaceholder : t.records.form.whatPlaceholder}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t.common.cancel}
        </Button>
        <Button type="submit" size="sm" disabled={!valid || busy}>
          {t.common.save}
        </Button>
      </div>
    </form>
  )
}
