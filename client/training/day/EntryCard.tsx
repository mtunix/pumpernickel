// The exercise card of the Training screen (TrainingPage.tsx): on top, the exercise to log now; under Done, one
// opened in its row. Its tiles are in SetTiles.tsx, the hint in NextStepHint.tsx, its fields in set-inputs.tsx and
// BandPicker.tsx (use-next-set.ts: what they make), the hang timer in HangTimer.tsx.
import { useState } from 'react'
import { Slot } from 'radix-ui'
import { ArrowLeftRight, Check, ChevronDown, ChevronRight, ChevronUp, CircleCheck, Info, Plus, Timer as TimerIcon, Undo2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { ConfirmDialog } from '../../common/ConfirmDialog.tsx'
import { formatShortDay, formatWeekdayShort } from '../../common/dates.ts'
import { HangTimer } from '../HangTimer.tsx'
import { useT } from '../../i18n/index.ts'
import { SettingInputs } from '../SettingInputs.tsx'
import { ExerciseInfo } from '../exercises/ExerciseInfo.tsx'
import { harderName, libraryName } from '../exercises/library.ts'
import { percentOfBody, progressionHint } from '../progression.ts'
import { offersTimer, timerFor } from '../timer.ts'
import { setRange, type SetValues } from '../../../shared/training/rules.ts'
import { type Band, bandOrderOf } from '../../../shared/training/bands.ts'
import { combinationText } from '../bands.ts'
import type { ClimbedBefore, Climbs, Gym } from '../../../shared/training/climbs.ts'
import { newBestOf } from '../gyms.ts'
import { BandPicker } from './BandPicker.tsx'
import { ClimbCounters } from './ClimbCounters.tsx'
import { detailsLabel, notesSets, setLabel, setsLabel, settingText } from '../sets.ts'
import { formatNumber, useUnits, weightUnit } from '../../common/units.ts'
import { NameBadges, isDone, recordOf, targetOf } from './rows.tsx'
import { NextStepHint } from './NextStepHint.tsx'
import { DoneSetRow, SetSteppers, SettingField } from './set-inputs.tsx'
import { SetTiles } from './SetTiles.tsx'
import { useNextSet } from './use-next-set.ts'
import type { DayEntry, Exercise, SetDetail, Setting, Timer, Track } from '../types.ts'

/** What the cards of a day have in common. */
export type DayShown = {
  date: string
  exercises: Exercise[] // all of yours, archived ones too
  loading: boolean // they are not known yet
  bands: readonly Band[] // the person's, archived ones too (the sets done with them name them)
  gyms: readonly Gym[] | undefined // the person's, archived ones too; undefined: not loaded
  climbedBefore: ClimbedBefore | undefined // before this date
  bodyKg: number | null // on this date, for % of body weight
}

/** What a card does with its exercise: on the day, and (the last ones) to the exercise itself. */
export type EntryActions = {
  changeSetsDone: (setsDone: number, values?: SetValues, byHangTimer?: boolean) => void
  changeDetail: (detail: SetDetail) => void // typed: saved a moment later, or
  leaveField: () => void // at once
  changeClimbs: (row: Climbs) => void
  skip: (skipped: boolean) => void
  swap?: () => void // for another exercise, on this day
  remove: () => void // an extra
  saveSetting: (value: number | null, before?: number) => Promise<boolean> // from this day on
  goToStep?: (skill: string, to: string[]) => void // the sheet to another step of a skill; missing on any day but today
  startTimer: () => void // the hang timer, which has a rest of its own
  saveTimer: (timer: Timer) => Promise<void>
  addSetting: (setting: Setting | null) => Promise<boolean>
  reloadExercises: () => void // a variation was added from the exercise's info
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
  day,
  actions,
  onFold,
  goOn,
}: {
  variant: 'focus' | 'inline'
  entry: DayEntry
  exercise?: Exercise
  day: DayShown
  actions: EntryActions
  onFold?: () => void // an inline card folds back into its row
  goOn?: { name: string; onGo: () => void } // once done on top: the exercise to go on to
}) {
  const { date, loading, exercises, bands, gyms, climbedBefore, bodyKg } = day
  const [showDetails, setShowDetails] = useState(false)
  const [timerOpen, setTimerOpen] = useState(false)
  const [addingSetting, setAddingSetting] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const units = useUnits()
  const unit = weightUnit(units)
  const t = useT()
  const tt = t.training
  const names = tt.fields

  const linked = libraryName(exercise?.libraryId) !== undefined // to a library exercise, whose info the card opens
  const measure = exercise?.measure ?? 'reps'
  const track: Track = exercise?.track ?? 'sets'
  const assisted = bandOrderOf(exercise) === 'least help first'
  const harder = harderName(exercise?.libraryId, exercises) // for the hint to name
  const done = isDone(entry)
  const focus = variant === 'focus'
  const tracked = notesSets(track)
  const setting = exercise?.setting ?? null // what makes it harder without kg; its value is the day's, not per set
  const body = exercise?.bodyweight ? { kg: bodyKg } : null
  const hint = done ? null : progressionHint(entry, measure, track, setting, units, bands, assisted, harder, body, { exercise: exercise?.libraryId, date })
  const next = useNextSet(entry, exercise, bands, hint)
  const { fields } = next
  const { easier } = fields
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
  const canSkip = entry.setsDone === 0 && !entry.extra
  // done sets to correct, or a setting to add (kept open while it is filled in: its name alone already saves it)
  // (a bouldering session has no reps to note: only those from before it noted boulders)
  const hasDetails = (entry.setsDone > 0 && (track !== 'climbs' || entry.details.length > 0)) || (tracked && !!exercise && (!setting || addingSetting))
  const withSetting = (text: string, value: number | null | undefined) => [text, settingText(value, setting)].filter(Boolean).join(' · ')
  const lastTime = tracked && entry.previous ? withSetting(detailsLabel(entry.previous.details, measure, units, bands, assisted), entry.previous.setting) : ''
  // The personal record before today, to beat; not repeated when it was set last time (that line shows it).
  const best = tracked && entry.best && entry.best.date !== entry.previous?.date ? entry.best : null
  const record = recordOf(entry, exercise, bands)
  const newBest = !!record || !!newBestOf(gyms ?? [], climbs, climbedBefore)
  // A weight to choose with nothing to go by: no set of it, ever, and none today. (Of one whose kg are added to the body's
  // own weight, none is a choice too.)
  const firstWeight =
    !done && !entry.setsDone && !entry.previous && !entry.best && tracked && fields.kg && !fields.seconds && !fields.bands && !!exercise && !exercise.bodyweight
  const canLog = !loading && (!tracked || next.values !== undefined)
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
  // What the hang timer says the set is done with: its kg as typed, its bands.
  const timerLoad = [
    tracked && next.values?.weightKg && `${next.typed.kg.trim()} ${unit}`,
    tracked && next.values?.bands && combinationText(next.values.bands, bands),
  ]
    .filter(Boolean)
    .join(t.sets.bandsJoin)

  function addSet() {
    if (!tracked) return actions.changeSetsDone(nextSet)
    actions.changeSetsDone(nextSet, next.values)
    next.reset()
  }

  // One amount (reps) sits beside Log, and more get their own row, labelled. Beside Log its label is only read out, as Log
  // names it ("12 reps"), unless there is no set to go by: then the field starts empty and says what it counts.
  const beside = !easier && !fields.timed && !fields.kg
  const steppers = tracked && <SetSteppers next={next} quiet={beside && next.suggested.reps !== null} />
  // A session kept apart (on a holiday): its Last time and hint are of the sessions kept apart (the server's previous).
  const meta = [targetOf(entry), entry.notes, entry.apart && tt.keptApart(entry.name)].filter(Boolean).join(' · ')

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
              {actions.swap && !entry.extra && !done && (
                <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={tt.swap.title(entry.name)} onClick={actions.swap}>
                  <ArrowLeftRight />
                </Button>
              )}
              {canSkip && (
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => actions.skip(true)}>
                  {tt.skip}
                </Button>
              )}
              {done && <CircleCheck role="img" aria-label={tt.done} className="mt-1 size-5 shrink-0 text-success" />}
              {entry.extra && (
                <AskFirst question={sessionGoes ?? setsGo} onConfirm={actions.remove}>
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
                  onSave={actions.saveSetting}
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
            <SetTiles entry={entry} exercise={exercise} bands={bands} record={record?.setNumber} />
          </div>

          {hint && (
            <NextStepHint
              hint={hint}
              exercise={exercise}
              bodyKg={bodyKg}
              bands={bands}
              next={next}
              onSaveSetting={(value) => void actions.saveSetting(value)}
              onStep={actions.goToStep}
            />
          )}

          {firstWeight && <p className="text-[13px] text-muted-foreground">{tt.firstWeight}</p>}
          {easier && <div className="-mb-1 text-center text-xs text-muted-foreground">{tt.eachSetEasier(entry.name, easier)}</div>}
          {fields.timed && <div className="-mb-1 text-center text-xs text-muted-foreground">{tt.eachSetTimed}</div>}
          {!beside && steppers && <div className="@container grid grid-cols-2 gap-2">{steppers}</div>}
          {fields.bands && (
            <BandPicker name={names.of(names.bands, names.nextSet)} ids={next.typed.bands} bands={bands} assisted={assisted} onChange={next.pickBands} />
          )}
          {climbing && <ClimbCounters name={entry.name} climbs={climbs} gyms={gyms} before={climbedBefore} onChange={actions.changeClimbs} />}
          <div className={cn('flex flex-wrap justify-center gap-2', next.suggested.reps === null ? 'items-end' : 'items-center')}>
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
              <span className="truncate">{track !== 'climbs' ? tt.logSet(nextSet, next.label) : another ? tt.climbs.logAnother : tt.climbs.logSession}</span>
            </Button>
          </div>

          {(entry.setsDone > 0 || hasDetails) && (
            <div className="-my-1 flex justify-center gap-1">
              {entry.setsDone > 0 && (
                <AskFirst question={entry.setsDone === 1 ? sessionGoes : undefined} onConfirm={() => actions.changeSetsDone(entry.setsDone - 1)}>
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
                  onChange={(values) => actions.changeDetail({ setNumber, ...values })}
                  onLeave={actions.leaveField}
                />
              ))}
              {tracked &&
                exercise &&
                (addingSetting || !setting) &&
                // stays open while it is filled in: the name alone already saves it
                (addingSetting ? (
                  <div className="flex flex-col gap-1.5">
                    <SettingInputs setting={setting} onSave={actions.addSetting} autoFocus />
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

          {done && goOn && (
            <Button variant="default" size="lg" className="h-11" onClick={goOn.onGo}>
              {tt.goNext(goOn.name)} <ChevronRight />
            </Button>
          )}
        </CardContent>
      </Card>
      {linked && (
        <ExerciseInfo
          libraryId={exercise!.libraryId!}
          name={entry.name}
          have={exercises}
          onAdded={actions.reloadExercises}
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
          countsSeconds={fields.seconds}
          onSaveTimer={actions.saveTimer}
          onStart={actions.startTimer}
          setsDone={entry.setsDone}
          setsPlanned={entry.sets ? setRange(entry.sets).max : null}
          load={timerLoad ? tt.withLoad(timerLoad) : ''}
          // (not open while a field holds no number) The seconds held, when it says them, instead of the ones typed.
          onSetDone={(held) => actions.changeSetsDone(nextSet, tracked && next.values ? { ...next.values, reps: held ?? next.values.reps } : undefined, true)}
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
    <ConfirmDialog title={question.title} text={question.text} cancel={question.keep} confirm={question.confirm} destructive onConfirm={onConfirm}>
      {children}
    </ConfirmDialog>
  )
}
