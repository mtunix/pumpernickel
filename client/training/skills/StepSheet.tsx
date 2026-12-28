// Going to another step of a skill: the next one, the one to choose of two, one step back, or a first one for the plan.
// It shows what the step asks for and what changes in the plan, as the server works it out (StepPreview), then does it with
// one tap and says from when it counts.
// Opened from the skill's page (SkillPage.tsx) and from the hint on Training (day/NextStepHint.tsx).
import { Fragment, useEffect, useRef, useState } from 'react'
import { CircleCheck, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import type { NeedAnswer, SkillDetail, StepAnswer, StepMoved, StepPreview } from '../../../shared/training/skills/answers.ts'
import { laterThan, levelOf, levelsOf, nextOf, previousOf, skillOf, stepOf } from '../../../shared/training/skills/graph.ts'
import type { Skill, SkillStep } from '../../../shared/training/skills/skills.ts'
import { plannedReps } from '../../../shared/training/skills/standing.ts'
import { api, isSavedCopy } from '../../common/api.ts'
import { addDays, formatDay, formatShortDayOrDate, weekdayName } from '../../common/dates.ts'
import { ErrorLine } from '../../common/ErrorLine.tsx'
import { NotLoaded } from '../../common/NotLoaded.tsx'
import { usePageData } from '../../common/page-data.ts'
import { useBusy } from '../../common/use-busy.ts'
import { getT, useT } from '../../i18n/index.ts'
import { getStatus, useStatus } from '../../offline/status.ts'
import { ExerciseInfo } from '../exercises/ExerciseInfo.tsx'
import { libraryExercise } from '../exercises/library.ts'
import type { Exercise } from '../types.ts'
import { countsSeconds, exerciseName, targetText, weekdaysText } from './skill-text.ts'

/** to: the step to go to, or those to choose from; from: the one whose place in the plan it takes (all library ids). */
export type StepMove = { skill: string; to: string[]; from?: string }

export function StepSheet(props: {
  move: StepMove | undefined // undefined: closed
  today: string
  onMoved: (moved: StepMoved) => void // the plan has it; the sheet stays open and says so
  onRefused: () => void // it hasn't: what is behind the sheet may be out of date, so it is to be read again
  onClose: () => void
  focusAfter: () => void // closed after that, when the button that opened it may have gone
}) {
  const last = useRef(props.move) // still shown while the sheet closes
  if (props.move) last.current = props.move
  const moved = useRef(false)
  return (
    <Sheet open={!!props.move} onOpenChange={(open) => !open && props.onClose()}>
      <SheetContent
        side="center"
        className="mx-auto max-h-[80dvh] max-w-xl gap-0 overflow-hidden outline-none"
        onOpenAutoFocus={(event) => {
          moved.current = false
          focusSheet(event)
        }}
        onCloseAutoFocus={(event) => {
          if (!moved.current) return
          event.preventDefault()
          props.focusAfter()
        }}
      >
        {last.current && (
          <Move
            move={last.current}
            today={props.today}
            onMoved={(answer) => {
              moved.current = true
              props.onMoved(answer)
            }}
            onRefused={props.onRefused}
            onClose={props.onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

/** What is in the sheet: only there while it is open, so everything is read afresh each time. */
function Move(props: { move: StepMove; today: string; onMoved: (moved: StepMoved) => void; onRefused: () => void; onClose: () => void }) {
  const { move, today, onMoved, onRefused, onClose } = props
  const all = useT()
  const t = all.skills.sheet
  const skill = skillOf(move.skill)!
  const { online } = useStatus()
  const detail = usePageData<SkillDetail>(`/api/skills/${move.skill}`)
  const exercisesRead = usePageData<Exercise[]>('/api/exercises')
  const [picked, setPicked] = useState(move.to.length === 1 ? move.to[0] : undefined)
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [infoOpen, setInfoOpen] = useState(false)
  const [refused, setRefused] = useState<{ error: string; to: string; from?: string; preview: StepPreview }>() // and what was shown then
  const [moved, setMoved] = useState<StepMoved>()
  const [busy, run] = useBusy()

  const from = refused ? stepToLeave(detail.data, move.from, picked) : move.from
  const read = usePageData<StepPreview>(picked ? `/api/skills/${move.skill}/step?${new URLSearchParams({ to: picked, ...(from && { from }) })}` : null)
  // (The phone's saved copy is of another day, or of before the plan changed.)
  const preview = read.data && !isSavedCopy(read.data) ? read.data : undefined
  const isReadAgain = preview !== refused?.preview || !!read.readError
  const isRefused = !!refused && refused.to === picked
  const hasChanged = isRefused && !!preview && isReadAgain && (from !== refused.from || JSON.stringify(preview) !== JSON.stringify(refused.preview))
  const newDays = weekdays.filter((weekday) => !preview?.taken.includes(weekday))
  const isReady = !!preview && isReadAgain && (preview.replaces || newDays.length > 0)

  if (moved) return <Moved step={picked!} moved={moved} today={today} onClose={onClose} />

  async function putInPlan() {
    const shown = preview!
    try {
      const body = shown.replaces ? { to: picked, from } : { to: picked, weekdays: newDays }
      const answer = await api.post<StepMoved>(`/api/skills/${move.skill}/step`, body)
      setMoved(answer)
      onMoved(answer)
    } catch (e) {
      // (The plan may have been changed elsewhere.)
      // Without a connection it says so below, for as long as that lasts.
      setRefused({ error: getStatus().online ? (e as Error).message : '', to: picked!, from, preview: shown })
      read.reload()
      detail.reload()
      onRefused()
    }
  }

  const isBack = !!from && levelOf(skill, move.to[0]) < levelOf(skill, from)
  // (A step further off, or the other one of two, is neither.)
  const isNext = !!from && nextOf(skill, from).includes(move.to[0])
  const isOneBack = !!from && previousOf(skill, from).includes(move.to[0])
  const skipped = picked && detail.data ? skippedSteps(skill, detail.data.steps, picked, from) : []
  const isChoice = move.to.length > 1
  return (
    <>
      <div className="border-b px-4 pt-4 pr-12 pb-3">
        <p className="text-[11px] font-bold tracking-wider text-primary uppercase">
          {isNext ? t.next : isOneBack ? t.back : all.skills.stepOf(levelOf(skill, move.to[0]), levelsOf(skill))}
        </p>
        <SheetTitle className="font-semibold">{isChoice ? (isBack ? t.chooseBack : t.choose) : exerciseName(move.to[0])}</SheetTitle>
        <SheetDescription className={cn(!isChoice && 'sr-only')}>{isChoice ? all.skills.oneIsEnough : t.description}</SheetDescription>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {hasChanged ? (
          <p role="status" className="rounded-lg bg-primary/10 px-3 py-2.5">
            {t.changedMeanwhile}
          </p>
        ) : (
          <ErrorLine error={isRefused ? refused.error : ''} />
        )}
        {isChoice && (
          <div role="radiogroup" aria-label={isBack ? t.chooseBack : t.choose} className="grid grid-cols-2 gap-2">
            {move.to.map((id) => (
              <Choice key={id} step={stepOf(id)!.step} checked={picked === id} onPick={() => setPicked(id)} />
            ))}
          </div>
        )}
        {picked && (
          <Asks
            step={stepOf(picked)!.step}
            skill={skill}
            needs={isBack ? [] : (detail.data?.needs ?? [])}
            skipped={skipped}
            isChoice={isChoice}
            onHowTo={() => setInfoOpen(true)}
          />
        )}
        {picked && preview && (
          <>
            {preview.replaces ? (
              <InPlaceOf from={from!} to={picked} preview={preview} today={today} />
            ) : (
              <>
                <Weekdays to={picked} taken={preview.taken} picked={newDays} onChange={setWeekdays} />
                <p className="text-muted-foreground">{startText(preview, today)}</p>
              </>
            )}
            {skill.straightArm && (!preview.replaces || skipped.length > 0) && <p className="text-muted-foreground">{all.skills.caution.short}</p>}
          </>
        )}
        {picked && !preview && !online && <p className="text-muted-foreground">{all.offline.errors.needsConnection}</p>}
        {read.failed && online && <NotLoaded what={t.preview} onRetry={read.reload} />}
      </div>
      <div className="flex flex-col gap-2 border-t p-4">
        {!online && (!picked || preview) && <p className="text-muted-foreground">{all.offline.errors.needsConnection}</p>}
        <Button className="h-11" disabled={!online || busy || !isReady} onClick={() => void run(putInPlan)}>
          {t.putInPlan}
        </Button>
      </div>
      {picked && <ExerciseInfo libraryId={picked} have={exercisesRead.data ?? []} onAdded={exercisesRead.reload} open={infoOpen} onOpenChange={setInfoOpen} />}
    </>
  )
}

/**
 * The step to go from, once a move was refused and the skill is read again: as asked while the plan still has it, else the
 * step one is on by now, if that is planned and not the one to go to.
 */
function stepToLeave(detail: SkillDetail | undefined, from: string | undefined, to: string | undefined) {
  const planned = detail?.steps.filter((step) => step.planned.length).map(({ exercise }) => exercise) ?? []
  if (!detail || detail.step === to || planned.includes(from ?? '') || !planned.includes(detail.step)) return from
  return detail.step
}

/**
 * The steps on the way to one that going there skips, by level (two to choose from together): those after the one left
 * that one hasn't begun.
 */
function skippedSteps(skill: Skill, steps: readonly StepAnswer[], to: string, from?: string): string[][] {
  const before = steps.filter(({ exercise }) => laterThan(skill, exercise).includes(to))
  const levels = [...new Set(before.map(({ level }) => level))].filter((level) => !from || level > levelOf(skill, from))
  return levels
    .map((level) => before.filter((step) => step.level === level))
    .filter((oneOf) => oneOf.every(({ state }) => state === 'open'))
    .map((oneOf) => oneOf.map(({ exercise }) => exercise))
}

/** From when the plan will have it: the first day that changes, after a holiday, whose week stays. from: the step left. */
function startText({ startsOn, holidayUntil, days }: StepPreview, today: string, from?: string) {
  const t = getT().skills.sheet
  const first = days[0]?.plan ?? startsOn
  if (holidayUntil && first <= holidayUntil) return t.afterYourHoliday(formatDay(addDays(holidayUntil, 1)))
  if (first <= today) return t.fromToday
  if (first !== addDays(today, 1)) return t.fromLaterPlan(formatShortDayOrDate(first, today))
  // (With no later plan in between it is because the old step is done, skipped or swapped out today.)
  return from && !days[0]?.plan ? t.fromTomorrow : t.fromTomorrowOn
}

/** One of the steps to choose from. */
function Choice({ step, checked, onPick }: { step: SkillStep; checked: boolean; onPick: () => void }) {
  return (
    <label
      className={cn(
        'flex cursor-pointer flex-col gap-0.5 rounded-lg border p-2.5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
        checked && 'border-primary bg-primary/5 ring-1 ring-primary',
      )}
    >
      <span className="flex items-start gap-1.5 font-medium">
        <input type="radio" name="step" className="sr-only" checked={checked} onChange={onPick} />
        <span
          aria-hidden
          className={cn('mt-0.5 flex size-4 shrink-0 rounded-full border', checked ? 'border-[5px] border-primary' : 'border-muted-foreground/60')}
        />
        <span className="min-w-0 hyphens-auto wrap-break-word">{exerciseName(step.exercise)}</span>
      </span>
      <span className="text-muted-foreground tabular-nums">{targetText(step.target, step.exercise)}</span>
    </label>
  )
}

/**
 * What the step asks for (one to choose shows its target itself), the steps skipped with it, what usually comes before it
 * or those and is still open, and the way to how it is done. needs: the skill's; none going back, as one has been past them.
 */
function Asks(props: { step: SkillStep; skill: Skill; needs: NeedAnswer[]; skipped: string[][]; isChoice: boolean; onHowTo: () => void }) {
  const { step, skill, needs, skipped, isChoice, onHowTo } = props
  const all = useT()
  const t = all.skills
  const onTheWay = [...skipped.flat(), step.exercise]
  const withFirst = onTheWay.some((exercise) => levelOf(skill, exercise) === 1)
  const open = needs.filter((need) => !need.met && (need.before === null ? withFirst : onTheWay.includes(need.before)))
  return (
    <div className="flex flex-col items-start gap-2">
      {!isChoice && (
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-xs text-muted-foreground">{t.target}</span>
          <span className="text-base font-semibold tabular-nums">{targetText(step.target, step.exercise)}</span>
          <span className="text-xs text-muted-foreground">{step.exercise === skill.goal ? t.once : t.twice}</span>
        </p>
      )}
      {skipped.length > 0 && (
        <p className="text-muted-foreground">{t.sheet.skips(skipped.map((oneOf) => oneOf.map(exerciseName).join(` ${all.sets.hint.or} `)).join(', '))}</p>
      )}
      {open.length > 0 && (
        <p className="text-muted-foreground">
          {t.sheet.openNeeds(open.map(({ exercise, target }) => `${exerciseName(exercise)} ${targetText(target, exercise)}`).join(', '))}
        </p>
      )}
      <Button variant="link" className="h-auto min-h-11 max-w-full p-0 text-left whitespace-normal" onClick={onHowTo}>
        <Info /> {t.sheet.howTo(exerciseName(step.exercise))}
      </Button>
    </div>
  )
}

/** "9–15 s" stays on one line, up to so many characters; a person's own words may break. */
const shortReps = 10

/** What a day plans of a step: "3 × 6–10 s per side". */
const planText = (sets: string, reps: string, exercise: string, perSide: string) =>
  `${sets ? `${sets}\u00a0×\u00a0` : ''}${reps.replaceAll(' ', reps.length <= shortReps ? '\u00a0' : ' ')}${libraryExercise(exercise)?.perSide ? ` ${perSide}` : ''}`

/** The days on which the step takes the place of the one before, with what is planned then, and from when; those of later plans apart. */
function InPlaceOf({ from, to, preview, today }: { from: string; to: string; preview: StepPreview; today: string }) {
  const all = useT()
  const t = all.skills.sheet
  const { days } = preview
  const plans = [...new Set(days.map(({ plan }) => plan))]
  const titleOf = (i: number) => (i ? t.alsoFrom(formatShortDayOrDate(plans[i]!, today)) : t.inPlaceOf(exerciseName(from)))
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="font-medium">{titleOf(0)}</h3>
      {plans.map((plan, i) => (
        <Fragment key={plan}>
          {i > 0 && <h4 className="mt-1.5 text-muted-foreground">{titleOf(i)}</h4>}
          <ul aria-label={titleOf(i)} className="divide-y rounded-lg border">
            {days
              .filter((day) => day.plan === plan)
              .map(({ weekday, sets, reps, isThere }) => (
                <li key={weekday} className="flex min-h-10 items-center justify-between gap-3 px-3">
                  <span>{weekdayName(weekday)}</span>
                  <span className="text-right">
                    {isThere && <span className="text-muted-foreground">{t.already} </span>}
                    <span className="font-medium tabular-nums">{planText(sets, reps, to, all.setup.library.perSide)}</span>
                  </span>
                </li>
              ))}
          </ul>
          {i === 0 && <p className="text-muted-foreground">{startText(preview, today, from)}</p>}
        </Fragment>
      ))}
    </section>
  )
}

/** For a step with none to take the place of: the days to train it on. */
function Weekdays(props: {
  to: string
  taken: number[] // those that have the step already
  picked: number[]
  onChange: (weekdays: number[]) => void
}) {
  const { to, taken, picked, onChange } = props
  const all = useT()
  const t = all.skills.sheet
  const { target } = stepOf(to)!.step
  const reps = plannedReps(target, countsSeconds(to) ? 'seconds' : 'reps')
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 font-medium">{taken.length ? t.whichMoreDays : t.whichDays}</legend>
      {taken.length > 0 && <p className="text-muted-foreground">{all.skills.planned(weekdaysText(taken))}</p>}
      <div className="grid grid-cols-7 gap-1">
        {[1, 2, 3, 4, 5, 6, 7].map((weekday) => {
          const isPicked = picked.includes(weekday)
          const isTaken = taken.includes(weekday)
          return (
            <label
              key={weekday}
              className={cn(
                'flex h-11 cursor-pointer items-center justify-center rounded-lg border text-[13px] select-none has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                isPicked && 'border-primary bg-primary font-medium text-primary-foreground',
                isTaken && 'cursor-default border-transparent bg-muted text-muted-foreground',
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                aria-label={weekdayName(weekday)}
                checked={isPicked || isTaken}
                disabled={isTaken}
                onChange={() => onChange(isPicked ? picked.filter((day) => day !== weekday) : [...picked, weekday].sort())}
              />
              <span aria-hidden>{weekdayName(weekday, 'short')}</span>
            </label>
          )
        })}
      </div>
      <p className="text-muted-foreground">{t.eachTime(planText(`${target.sets}`, reps, to, all.setup.library.perSide))}</p>
    </fieldset>
  )
}

/** Afterwards: that it is in the plan, and from when. */
function Moved({ step, moved, today, onClose }: { step: string; moved: StepMoved; today: string; onClose: () => void }) {
  const all = useT()
  const t = all.skills.sheet
  const done = useRef<HTMLButtonElement>(null)
  useEffect(() => done.current?.focus(), []) // (the button tapped went with what was here before)
  const name = exerciseName(step)
  const { startsOn, holidayUntil } = moved
  const from = startsOn <= today ? t.today : startsOn === addDays(today, 1) ? t.tomorrow : formatShortDayOrDate(startsOn, today)
  return (
    <>
      <div className="flex flex-col items-center gap-2 px-6 pt-8 pb-4 text-center">
        <CircleCheck className="size-9 text-success" aria-hidden />
        <SheetTitle className="font-semibold">{t.moved}</SheetTitle>
        <SheetDescription id="moved" role="status" className="text-foreground">
          {holidayUntil ? t.afterHoliday(name, formatShortDayOrDate(holidayUntil, today)) : t.counts(name, from)}
        </SheetDescription>
      </div>
      <div className="p-4">
        <Button ref={done} aria-describedby="moved" className="h-11 w-full" onClick={onClose}>
          {all.common.done}
        </Button>
      </div>
    </>
  )
}
