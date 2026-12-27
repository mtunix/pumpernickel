// The exercise card of the Training screen (TrainingPage.tsx): on top, the exercise to log now; under Done, one
// opened in its row. Its fields are in set-inputs.tsx and BandPicker.tsx, the hang timer in HangTimer.tsx.
import { useRef, useState } from 'react'
import { Slot } from 'radix-ui'
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  Info,
  Plus,
  Timer as TimerIcon,
  TrendingUp,
  Trophy,
  Undo2,
  X,
} from 'lucide-react'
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
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { formatShortDay, formatWeekdayShort } from '../../common/dates.ts'
import { focusAfter } from '../../common/focus.ts'
import { HangTimer } from '../HangTimer.tsx'
import { getT, useT } from '../../i18n/index.ts'
import { SettingInputs } from '../SettingInputs.tsx'
import { ExerciseInfo } from '../exercises/ExerciseInfo.tsx'
import { libraryName } from '../exercises/library.ts'
import { percentOfBody, progressionHint } from '../progression.ts'
import { offersTimer, timerFor } from '../timer.ts'
import { setRange, type SetValues } from '../../../shared/training/rules.ts'
import { bandIdsOf, type Band } from '../../../shared/training/bands.ts'
import { combinationText } from '../bands.ts'
import type { ClimbedBefore, Climbs, Gym } from '../../../shared/training/climbs.ts'
import { newBestOf } from '../gyms.ts'
import { BandDots, BandPicker } from './BandPicker.tsx'
import { ClimbCounters } from './ClimbCounters.tsx'
import { setFields, type TypedSet, typedOf, valuesOf } from '../set-fields.ts'
import { detailsLabel, loadText, notesSets, parseAmount, parseLoad, setLabel, setsLabel, settingText, suggestedBands, suggestedSet } from '../sets.ts'
import { formatNumber, loadStep, type UnitSystem, useUnits, weightUnit } from '../../common/units.ts'
import { NameBadges, isDone, recordOf, targetOf } from './rows.tsx'
import { DoneSetRow, SettingField, Stepper } from './set-inputs.tsx'
import type { DayEntry, Exercise, SetDetail, Setting, Timer, Track } from '../types.ts'

/**
 * A set in a tile: "12 × 20", "4+4", "45 s", "12 in 45 s"; "" for nothing noted. With bands: the amount ("12 ×", with
 * kg too "5 × 60"), and the bands to show after it as swatches (BandDots).
 */
function tileOf(detail: SetDetail | undefined, measure: Exercise['measure'], units: UnitSystem): { text: string; bands: number[] | null } {
  const bands = detail?.bands?.length ? detail.bands : null
  const text = tileText(detail, measure, units)
  return { text: bands && text && detail?.weightKg === null ? `${text} ×` : text, bands }
}

/** A set's amount and kg in a tile. */
function tileText(detail: SetDetail | undefined, measure: Exercise['measure'], units: UnitSystem) {
  if (!detail) return ''
  const t = getT().sets
  const reps = detail.reps === null ? '' : detail.easierReps === null ? String(detail.reps) : `${detail.reps}+${detail.easierReps}`
  const amount =
    detail.timedReps != null
      ? reps
        ? t.inTime(String(detail.timedReps), `${reps} ${t.secondsUnit}`)
        : String(detail.timedReps)
      : reps && measure === 'seconds'
        ? `${reps} ${t.secondsUnit}`
        : reps
  if (detail.weightKg === null) return amount
  return amount ? `${amount} × ${loadText(detail.weightKg, units)}` : `${loadText(detail.weightKg, units)} ${weightUnit(units)}`
}

/**
 * One exercise opened: its sets as tiles (today's over last time's), the next set with − and + and one Log button that
 * logs it as it stands. 'focus' is the card on top (Up next); 'inline' a done exercise opened in its row. Done sets
 * are corrected and noted under Details.
 */
export function EntryCard({
  variant,
  entry,
  exercise,
  exercises,
  loading,
  harder,
  bands,
  gyms,
  climbedBefore,
  bodyKg,
  date,
  onChange,
  onStartTimer,
  onSaveTimer,
  onSaveSetting,
  onAddSetting,
  onRemove,
  onSkip,
  onExerciseAdded,
  onSwap,
  onChangeDetail,
  onChangeClimbs,
  onLeaveField,
  onFold,
  next,
}: {
  variant: 'focus' | 'inline'
  entry: DayEntry
  exercise?: Exercise
  exercises: Exercise[] // all of yours, archived ones too
  loading: boolean // they are not known yet
  harder?: string // the next harder variation, for the hint to name
  bands: readonly Band[] // the person's, archived ones too (the sets done with them name them)
  gyms: readonly Gym[] | undefined // the person's, archived ones too; undefined: not loaded
  climbedBefore: ClimbedBefore | undefined // before this date
  bodyKg: number | null // on this date, for % of body weight
  date: string
  onChange: (setsDone: number, values?: SetValues, byHangTimer?: boolean) => void
  onStartTimer: () => void // the hang timer
  onSaveTimer: (timer: Timer) => void
  onSaveSetting: (value: number | null, before?: number) => Promise<boolean>
  onAddSetting: (setting: Setting | null) => Promise<boolean>
  onRemove: () => void
  onSkip: (skipped: boolean) => void
  onExerciseAdded: () => void // a variation, from the exercise's info
  onSwap?: () => void // to another exercise, for this day
  onChangeDetail: (detail: SetDetail) => void
  onChangeClimbs: (row: Climbs) => void
  onLeaveField: () => void
  onFold?: () => void // an inline card folds back into its row
  next?: { name: string; onGo: () => void } // once done on top: the exercise to go on to
}) {
  const [showDetails, setShowDetails] = useState(false)
  const [typedNext, setTypedNext] = useState<Omit<TypedSet, 'bands'>>() // unset: the suggestion
  const [picked, setPicked] = useState<{ bands: TypedSet['bands'] }>() // unset: the suggestion
  const [timerOpen, setTimerOpen] = useState(false)
  const [addingSetting, setAddingSetting] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [hintOpen, setHintOpen] = useState(false) // the hint in full, not cut to two lines
  const hintText = useRef<HTMLButtonElement>(null)
  const units = useUnits()
  const unit = weightUnit(units)
  const t = useT()
  const tt = t.training
  const names = tt.fields

  const linked = libraryName(exercise?.libraryId) !== undefined // to a library exercise, whose info the card opens
  const measure = exercise?.measure ?? 'reps'
  const track: Track = exercise?.track ?? 'sets'
  const fields = setFields(exercise)
  const { easier, seconds, assisted } = fields
  const target = targetOf(entry)
  const { min, max } = setRange(entry.sets)
  const done = isDone(entry)
  const focus = variant === 'focus'
  const tracked = notesSets(track)
  // Boulders per colour: of a bouldering session, and of one noted before its exercise logged something else.
  const climbs = entry.climbs ?? []
  const climbing = track === 'climbs' || climbs.length > 0
  const another = track === 'climbs' && entry.setsDone > 0 // another session the same day
  // What is asked first where something noted goes along: the boulders, with their session (climbsWithin); an extra's sets.
  const sessionGoes = climbs.length
    ? {
        title: tt.climbs.undoSessionTitle,
        text: tt.climbs.bouldersGo(climbs.reduce((sum, row) => sum + row.flashes + row.sends + row.tries, 0)),
        keep: tt.climbs.keepSession,
        confirm: tt.climbs.confirmUndo,
      }
    : undefined
  const ask = tt.removeExtraAsk
  const setsGo =
    entry.setsDone > 0 && track !== 'climbs'
      ? { title: ask.title(entry.name), text: ask.setsGo(entry.setsDone), keep: ask.keep, confirm: ask.confirm }
      : undefined
  const suggestion = suggestedSet(entry)
  const nextTyped: TypedSet = {
    ...(typedNext ?? typedOf(suggestion, units)),
    bands: picked ? picked.bands : suggestedBands(entry, bands, assisted),
  }
  const canSkip = entry.setsDone === 0 && !entry.extra
  const setting = exercise?.setting ?? null // what makes it harder without kg; its value is the day's, not per set
  // done sets to correct, or a setting to add (kept open while it is filled in: its name alone already saves it)
  // (a bouldering session has no reps to note: only those from before it noted boulders)
  const hasDetails = (entry.setsDone > 0 && (track !== 'climbs' || entry.details.length > 0)) || (tracked && !!exercise && (!setting || addingSetting))
  const withSetting = (text: string, value: number | null | undefined) => [text, settingText(value, setting)].filter(Boolean).join(' · ')
  const lastTime = tracked && entry.previous ? withSetting(detailsLabel(entry.previous.details, measure, units, bands, assisted), entry.previous.setting) : ''
  // The personal record before today, to beat; not repeated when it was set last time (that line shows it).
  const best = tracked && entry.best && entry.best.date !== entry.previous?.date ? entry.best : null
  const record = recordOf(entry, exercise, bands)
  const newBest = !!record || !!newBestOf(gyms ?? [], climbs, climbedBefore)
  const hint = done ? null : progressionHint(entry, measure, track, setting, units, bands, assisted, harder, exercise?.bodyweight ? { kg: bodyKg } : null)
  const hintKg = hint && 'kg' in hint ? hint.kg : undefined // null: without any added
  // undefined: a field holds no number (yet), or an assisted set's bands are not picked, so nothing is logged
  const nextValues = valuesOf(nextTyped, fields, units, undefined, [suggestion.weightKg, hintKg])
  const canLog = !loading && (!tracked || nextValues !== undefined)
  // % of body weight, for exercises whose kg are added to it: the heaviest set last time, the record.
  const ofBody = (kg: number | null, body: number | null | undefined) => {
    const percent = exercise?.bodyweight ? percentOfBody(kg, body) : null
    return percent === null ? '' : ` · ${tt.percentOfBody(formatNumber(percent, { digits: 0 }))}`
  }
  const lastKg =
    entry.previous?.details.reduce<number | null>((max, d) => (d.weightKg !== null && (max === null || d.weightKg > max) ? d.weightKg : max), null) ?? null
  const timer = timerFor(exercise, entry.reps)
  const hasTimer = offersTimer(exercise, entry.reps)
  const nextSet = entry.setsDone + 1
  const nextLabel = tracked && nextValues ? setLabel(nextValues, measure, units, bands, assisted) : ''
  // What the hang timer says the set is done with: its kg as typed, its bands.
  const timerLoad = [
    tracked && nextValues?.weightKg && `${nextTyped.kg.trim()} ${unit}`,
    tracked && nextValues?.bands && combinationText(nextValues.bands, bands),
  ]
    .filter(Boolean)
    .join(t.sets.bandsJoin)
  const typeNext = (typed: Partial<TypedSet>) => setTypedNext({ ...nextTyped, ...typed })
  // Whether the next set is as the hint says already: then there is nothing to use.
  const asHinted =
    hint?.kind === 'bands'
      ? nextTyped.bands !== undefined && String(bandIdsOf(nextTyped.bands)) === String(bandIdsOf(hint.bands))
      : hintKg !== undefined && parseLoad(nextTyped.kg, units) === parseLoad(loadText(hintKg, units), units)
  /** Fills in what the hint says. Its button goes with that, so the focus goes on to the hint itself. */
  const takeHint = (fill: () => void) => focusAfter(fill, () => hintText.current)
  // A tile per planned set (the ones over the lower end dashed), more once more are done; an extra shows the next too.
  const tiles = Array.from({ length: entry.sets ? Math.max(max, entry.setsDone) : nextSet }, (_, i) => i + 1)

  function addSet() {
    if (!tracked) return onChange(nextSet)
    onChange(nextSet, nextValues)
    setTypedNext(undefined)
    setPicked(undefined)
  }

  // One amount (reps) sits beside Log, and more get their own row, labelled. Beside Log its label is only read out, as Log
  // names it ("12 reps"), unless there is no set to go by: then the field starts empty and says what it counts.
  const beside = !easier && !fields.timed && !fields.kg
  const steppers = tracked
    ? [
        <Stepper
          key="reps"
          quiet={beside && suggestion.reps !== null}
          label={seconds ? names.seconds : names.repsShort}
          field={names.of(seconds ? names.seconds : names.reps, names.nextSet)}
          text={nextTyped.reps}
          step={seconds ? 5 : 1}
          min={0}
          parse={parseAmount}
          onChange={(reps) => typeNext({ reps })}
        />,
        easier && (
          <Stepper
            key="easier"
            label={easier}
            field={names.of(names.easier(easier, seconds), names.nextSet)}
            text={nextTyped.easier}
            step={seconds ? 5 : 1}
            min={0}
            parse={parseAmount}
            onChange={(easier) => typeNext({ easier })}
          />
        ),
        fields.timed && (
          <Stepper
            key="timed"
            label={names.timedShort}
            field={names.of(names.timed, names.nextSet)}
            text={nextTyped.timed}
            step={1}
            min={0}
            parse={parseAmount}
            onChange={(timed) => typeNext({ timed })}
          />
        ),
        fields.kg && (
          <Stepper
            key="kg"
            label={unit}
            field={names.of(unit, names.nextSet)}
            text={nextTyped.kg}
            step={loadStep(parseLoad(nextTyped.kg, units) ?? 0, units)}
            parse={(text) => parseLoad(text, units)}
            decimal
            onChange={(kg) => typeNext({ kg })}
          />
        ),
      ].filter(Boolean)
    : []
  // A session kept apart (on a holiday): its Last time and hint are of the sessions kept apart (the server's previous).
  const meta = [target, entry.notes, entry.apart && tt.keptApart(entry.name)].filter(Boolean).join(' · ')

  return (
    <li aria-label={entry.name} className={cn(!focus && 'px-3.5 py-2.5')}>
      <Card
        size="sm"
        className={cn(
          'transition-colors',
          !focus && 'overflow-visible bg-transparent py-0 ring-0 [--card-spacing:0]',
          focus && (done ? 'bg-success/10 ring-success/40' : 'shadow-sm ring-primary/45'),
        )}
      >
        <CardContent className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-start justify-end gap-1">
            {/* (at least a third of a small phone: the buttons go below it, together, when they don't fit beside it) */}
            <div className="flex min-w-28 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1 pt-1">
              {focus && (
                <h3 className={cn('text-[11px] font-bold tracking-wider uppercase', done ? 'text-success' : 'text-primary')}>
                  {done ? tt.justDone : tt.upNext}
                </h3>
              )}
              {linked ? (
                // The name itself opens it: a button of its own would take the room of a long name on a small phone.
                <button
                  type="button"
                  className="-my-1.5 py-1.5 text-left text-base leading-snug font-semibold outline-none focus-visible:underline"
                  aria-label={t.exercises.info.about(entry.name)}
                  onClick={() => setInfoOpen(true)}
                >
                  {entry.name} <Info className="mb-0.5 inline size-4 text-muted-foreground" aria-hidden />
                </button>
              ) : (
                <span className="text-base leading-snug font-semibold">{entry.name}</span>
              )}
              <NameBadges entry={entry} record={newBest} />
            </div>
            <div className="flex max-w-full flex-wrap items-start justify-end gap-1">
              {hasTimer && (
                <Button variant="ghost" size="sm" className="text-muted-foreground" disabled={!canLog} onClick={() => setTimerOpen(true)}>
                  <TimerIcon /> {tt.timer}
                </Button>
              )}
              {onSwap && !entry.extra && !done && (
                <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={tt.swap.title(entry.name)} onClick={onSwap}>
                  <ArrowLeftRight />
                </Button>
              )}
              {canSkip && (
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onSkip(true)}>
                  {tt.skip}
                </Button>
              )}
              {done && <CircleCheck role="img" aria-label={tt.done} className="mt-1 size-5 shrink-0 text-success" />}
              {entry.extra && (
                <AskFirst question={sessionGoes ?? setsGo} onConfirm={onRemove}>
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={tt.removeExtra}>
                    <X />
                  </Button>
                </AskFirst>
              )}
              {onFold && (
                <Button
                  data-fold={entry.exerciseId}
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label={tt.fold}
                  aria-expanded
                  onClick={onFold}
                >
                  <ChevronUp />
                </Button>
              )}
            </div>
          </div>

          {(meta || setting) && (
            <div className="-mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              {meta && <span>{meta}</span>}
              {setting && (
                <SettingField
                  key={date}
                  setting={setting}
                  name={entry.name}
                  date={date}
                  current={entry.setting ?? null}
                  // the days logged before get no value of their own until asked once, on the day of the first one
                  askBefore={!!entry.previous && entry.previous.setting == null}
                  onSave={onSaveSetting}
                />
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground tabular-nums">{setsLabel(entry.setsDone, entry.sets)}</span>
              {lastTime && (
                <span>
                  {' · '}
                  {tt.lastTime(formatWeekdayShort(entry.previous!.date))}
                  <span className="font-medium text-foreground tabular-nums">{lastTime}</span>
                  {ofBody(lastKg, entry.previous!.bodyKg)}
                  {entry.previous!.rpe != null && ` · RPE ${entry.previous!.rpe}`}
                </span>
              )}
              {best && (
                <span>
                  {' · '}
                  {tt.best(formatShortDay(best.date))}
                  <span className="font-medium text-foreground tabular-nums">{withSetting(setLabel(best, measure, units, bands, assisted), best.setting)}</span>
                  {ofBody(best.weightKg, best.bodyKg)}
                </span>
              )}
            </div>
            <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(Math.max(tiles.length, 2), 4)}, minmax(0, 1fr))` }}>
              {tiles.map((n) => {
                const doneSet = n <= entry.setsDone
                const doneTile = tileOf(
                  entry.details.find((d) => d.setNumber === n),
                  measure,
                  units,
                )
                const today = doneSet ? doneTile.text || (doneTile.bands ? '' : '✓') : n === nextSet ? tt.tileNext : '–'
                const was = tracked
                  ? tileOf(
                      entry.previous?.details.find((d) => d.setNumber === n),
                      measure,
                      units,
                    )
                  : null
                return (
                  <div
                    key={n}
                    className={cn(
                      // (taller when its parts don't fit beside each other: they go on a line below, nothing is cut)
                      'flex min-h-10 min-w-0 flex-col items-center justify-center rounded-lg border px-1 py-0.5 text-center leading-tight',
                      doneSet ? 'border-success/30 bg-success/10' : n === nextSet ? 'border-primary bg-background' : 'bg-background',
                      !doneSet && n > min && 'border-dashed',
                    )}
                  >
                    <span
                      className={cn(
                        'flex max-w-full flex-wrap items-center justify-center gap-x-1 text-[13px] font-semibold tabular-nums',
                        !doneSet && 'font-medium text-muted-foreground',
                      )}
                    >
                      <span>{today}</span>
                      {doneSet && doneTile.bands && <BandDots ids={doneTile.bands} bands={bands} />}
                      {doneSet && record?.setNumber === n && <Trophy role="img" aria-label={tt.badges.newBest} className="size-3 text-success" />}
                    </span>
                    {was?.bands ? (
                      <span className="flex max-w-full flex-wrap items-center justify-center gap-x-1 text-[11px] text-muted-foreground tabular-nums">
                        <span>
                          {tt.tileWas} <span className="inline-block">{was.text}</span>
                        </span>
                        <BandDots ids={was.bands} bands={bands} />
                      </span>
                    ) : (
                      was?.text && (
                        <span className="max-w-full text-[11px] text-muted-foreground tabular-nums">
                          {tt.tileWas} <span className="inline-block">{was.text}</span>
                        </span>
                      )
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {hint && (
            // On a small phone its button goes below the text, which would have too little room beside it.
            <div
              className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 rounded-lg bg-primary/10 py-1.5 pr-2.5 pl-2 text-[13px]"
              aria-label={tt.nextStep}
            >
              <div className="flex min-w-[min(100%,15rem)] flex-1 items-center gap-2">
                <TrendingUp className="size-3.5 shrink-0 text-primary" />
                <button
                  ref={hintText}
                  type="button"
                  className={cn(
                    'min-w-0 flex-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                    !hintOpen && 'line-clamp-2',
                  )}
                  aria-expanded={hintOpen}
                  onClick={() => setHintOpen(!hintOpen)}
                >
                  {hint.text}
                  {hintKg != null && exercise?.bodyweight && bodyKg
                    ? ` (${tt.percentOfBody(formatNumber(percentOfBody(hintKg, bodyKg) ?? 0, { digits: 0 }))})`
                    : ''}
                </button>
              </div>
              {hint.kind === 'setting' && (
                <Button variant="link" size="sm" className="h-auto shrink-0 p-0 font-semibold" onClick={() => onSaveSetting(hint.value)}>
                  {tt.use(settingText(hint.value, setting))}
                </Button>
              )}
              {hintKg !== undefined && !asHinted && (
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto shrink-0 p-0 font-semibold"
                  onClick={() => takeHint(() => typeNext({ kg: loadText(hintKg, units) }))}
                >
                  {hintKg === null ? t.sets.noLoad(unit) : tt.use(`${loadText(hintKg, units)} ${unit}`)}
                </Button>
              )}
              {hint.kind === 'bands' && !asHinted && (
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto shrink-0 p-0 font-semibold"
                  onClick={() => takeHint(() => setPicked({ bands: bandIdsOf(hint.bands) }))}
                >
                  {tt.use(hint.bands.length ? combinationText(hint.bands, bands) : t.sets.noBand)}
                </Button>
              )}
            </div>
          )}

          {easier && <div className="-mb-1 text-center text-xs text-muted-foreground">{tt.eachSetEasier(entry.name, easier)}</div>}
          {fields.timed && <div className="-mb-1 text-center text-xs text-muted-foreground">{tt.eachSetTimed}</div>}
          {!beside && steppers.length > 0 && <div className="@container grid grid-cols-2 gap-2">{steppers}</div>}
          {fields.bands && (
            <BandPicker
              name={names.of(names.bands, names.nextSet)}
              ids={nextTyped.bands}
              bands={bands}
              assisted={assisted}
              onChange={(bands) => setPicked({ bands })}
            />
          )}
          {climbing && <ClimbCounters name={entry.name} climbs={climbs} gyms={gyms} before={climbedBefore} onChange={onChangeClimbs} />}
          <div className={cn('flex flex-wrap justify-center gap-2', suggestion.reps === null ? 'items-end' : 'items-center')}>
            {beside && steppers}
            {/* Its label in full: beside the field where it fits, else on a line of its own. */}
            {/* A boulder logs its session, and hardly a day has two: once there is one, another is a small button. */}
            <Button
              data-log={entry.exerciseId}
              size={another ? 'sm' : 'lg'}
              variant={another ? 'ghost' : done ? 'outline' : 'default'}
              className={cn('h-11 max-w-full min-w-0', another ? 'text-muted-foreground' : 'grow text-[15px]')}
              disabled={!canLog}
              onClick={addSet}
            >
              {another ? <Plus /> : <Check />}
              <span className="truncate">{track !== 'climbs' ? tt.logSet(nextSet, nextLabel) : another ? tt.climbs.logAnother : tt.climbs.logSession}</span>
            </Button>
          </div>

          {(entry.setsDone > 0 || hasDetails) && (
            <div className="-my-1 flex justify-center gap-1">
              {entry.setsDone > 0 && (
                <AskFirst question={entry.setsDone === 1 ? sessionGoes : undefined} onConfirm={() => onChange(entry.setsDone - 1)}>
                  <Button variant="ghost" size="sm" className={cn('text-muted-foreground', climbing && 'h-11')}>
                    <Undo2 /> {track === 'climbs' ? tt.climbs.undoSession : tt.undoSet(entry.setsDone)}
                  </Button>
                </AskFirst>
              )}
              {hasDetails && (
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn('text-muted-foreground', climbing && 'h-11')}
                  aria-expanded={showDetails}
                  onClick={() => setShowDetails(!showDetails)}
                >
                  {tt.details} {showDetails ? <ChevronUp /> : <ChevronDown />}
                </Button>
              )}
            </div>
          )}

          {showDetails && hasDetails && (
            <div className="flex flex-col gap-2 border-t pt-2.5">
              {Array.from({ length: entry.setsDone }, (_, i) => i + 1).map((setNumber) => (
                <DoneSetRow
                  key={setNumber}
                  setNumber={setNumber}
                  fields={fields}
                  bands={bands}
                  detail={entry.details.find((detail) => detail.setNumber === setNumber)}
                  onChange={(values) => onChangeDetail({ setNumber, ...values })}
                  onLeave={onLeaveField}
                />
              ))}
              {tracked &&
                exercise &&
                (addingSetting || !setting) &&
                // stays open while it is filled in: the name alone already saves it
                (addingSetting ? (
                  <div className="flex flex-col gap-1.5">
                    <SettingInputs setting={setting} onSave={onAddSetting} autoFocus />
                    <Button variant="ghost" size="sm" className="self-end text-muted-foreground" onClick={() => setAddingSetting(false)}>
                      {t.common.done}
                    </Button>
                  </div>
                ) : (
                  <Button variant="link" size="sm" className="h-auto self-start p-0 text-xs text-muted-foreground" onClick={() => setAddingSetting(true)}>
                    {tt.addSetting(unit)}
                  </Button>
                ))}
            </div>
          )}

          {done && next && (
            <Button variant="default" size="lg" className="h-11" onClick={next.onGo}>
              {tt.goNext(next.name)} <ChevronRight />
            </Button>
          )}
        </CardContent>
      </Card>
      {linked && (
        <ExerciseInfo
          libraryId={exercise!.libraryId!}
          name={entry.name}
          have={exercises}
          onAdded={onExerciseAdded}
          open={infoOpen}
          onOpenChange={setInfoOpen}
        />
      )}
      {hasTimer && (
        <HangTimer
          open={timerOpen}
          onOpenChange={setTimerOpen}
          name={entry.name}
          timer={timer}
          countsSeconds={seconds}
          onSaveTimer={onSaveTimer}
          onStart={onStartTimer}
          setsDone={entry.setsDone}
          setsPlanned={entry.sets ? max : null}
          load={timerLoad ? tt.withLoad(timerLoad) : ''}
          // (not open while a field holds no number) The seconds held, when it says them, instead of the ones typed.
          onSetDone={(held) => onChange(nextSet, tracked && nextValues ? { ...nextValues, reps: held ?? nextValues.reps } : undefined, true)}
        />
      )}
    </li>
  )
}

type Question = { title: string; text: string; keep: string; confirm: string }

/** A button that takes something out of the day: with a question it asks first, as what was noted goes with it. */
function AskFirst({ question, onConfirm, children }: { question: Question | undefined; onConfirm: () => void; children: React.ReactElement }) {
  if (!question) return <Slot.Root onClick={onConfirm}>{children}</Slot.Root>
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{question.title}</AlertDialogTitle>
          <AlertDialogDescription>{question.text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{question.keep}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {question.confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
