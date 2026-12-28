// Going to another step of a skill: the next one, the one to choose of two, one step back, or a first one for the plan.
// It shows what the step asks for and what changes in the plan, then does it with one tap and says from when it counts.
// Opened from the skill's page (SkillPage.tsx) and from the hint on Training (day/NextStepHint.tsx).
import { useEffect, useRef, useState } from 'react'
import { CircleCheck, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import type { SkillDetail, StepAnswer, StepMoved } from '../../../shared/training/skills/answers.ts'
import { levelOf, levelsOf, nextOf, previousOf, skillOf, stepOf } from '../../../shared/training/skills/graph.ts'
import type { Skill } from '../../../shared/training/skills/skills.ts'
import { plannedReps } from '../../../shared/training/skills/standing.ts'
import { api } from '../../common/api.ts'
import { addDays, formatShortDayOrDate, weekdayName } from '../../common/dates.ts'
import { ErrorLine } from '../../common/ErrorLine.tsx'
import { usePageData } from '../../common/page-data.ts'
import { useBusy } from '../../common/use-busy.ts'
import { useT } from '../../i18n/index.ts'
import { useStatus } from '../../offline/status.ts'
import { ExerciseInfo } from '../exercises/ExerciseInfo.tsx'
import { libraryExercise } from '../exercises/library.ts'
import { planOn } from '../plan/plan-dates.ts'
import type { Day, Exercise, Plan, PlanEntry } from '../types.ts'
import { countsSeconds, exerciseName, targetText } from './skill-text.ts'
import { linkedTo, movedIn } from './step-plan.ts'

/** to: the step to go to, or those to choose from; from: the one whose place in the plan it takes (all library ids). */
export type StepMove = { skill: string; to: string[]; from?: string }

export function StepSheet(props: {
  move: StepMove | undefined // undefined: closed
  today: string
  onMoved: (moved: StepMoved) => void // the plan has it; the sheet stays open and says so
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
            onClose={props.onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

/** What is in the sheet: only there while it is open, so everything is read afresh each time. */
function Move({ move, today, onMoved, onClose }: { move: StepMove; today: string; onMoved: (moved: StepMoved) => void; onClose: () => void }) {
  const all = useT()
  const t = all.skills.sheet
  const skill = skillOf(move.skill)!
  const { online } = useStatus()
  const detail = usePageData<SkillDetail>(`/api/skills/${move.skill}`)
  const exercisesRead = usePageData<Exercise[]>('/api/exercises')
  const day = usePageData<Day>(move.from ? `/api/days/${today}` : null)
  const plansRead = usePageData<Plan[]>('/api/plans')
  const [picked, setPicked] = useState(move.to.length === 1 ? move.to[0] : undefined)
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [infoOpen, setInfoOpen] = useState(false)
  const [error, setError] = useState('')
  const [moved, setMoved] = useState<StepMoved>()
  const [busy, run] = useBusy()

  const exercises = exercisesRead.data
  const from = move.from && exercises ? linkedTo(exercises, move.from) : []
  // Sets of the old step today: the new one starts tomorrow, as on the server.
  const isDoneToday = !!day.data?.entries.some((entry) => from.includes(entry.exerciseId) && entry.setsDone > 0)
  const plan = plansRead.data && planOn(plansRead.data, isDoneToday ? addDays(today, 1) : today)
  const planRead = usePageData<PlanEntry[]>(plan ? `/api/plan?plan=${plan.id}` : null)
  const entries = plansRead.data && !plan ? [] : planRead.data

  const to = picked && exercises ? linkedTo(exercises, picked) : []
  const isKnown = !!exercises && !!entries && (!move.from || !!day.data)
  const change = isKnown ? movedIn(entries, from, to) : undefined
  const takesPlace = !!change && change.replaced.length + change.dropped.length > 0
  const isReady = !!picked && !!change && (takesPlace || weekdays.length > 0)

  if (moved) return <Moved step={picked!} moved={moved} today={today} onClose={onClose} />

  async function putInPlan() {
    try {
      const body = takesPlace ? { to: picked, from: move.from } : { to: picked, weekdays }
      const answer = await api.post<StepMoved>(`/api/skills/${move.skill}/step`, body)
      setMoved(answer)
      onMoved(answer)
    } catch (e) {
      setError((e as Error).message)
      planRead.reload() // (it may have been changed elsewhere)
    }
  }

  const isBack = !!move.from && levelOf(skill, move.to[0]) < levelOf(skill, move.from)
  // (A step further off, or the other one of two, is neither.)
  const isNext = !!move.from && nextOf(skill, move.from).includes(move.to[0])
  const isOneBack = !!move.from && previousOf(skill, move.from).includes(move.to[0])
  const steps = move.to.map((id) => detail.data?.steps.find((step) => step.exercise === id)).filter((step) => !!step)
  const step = steps.find(({ exercise }) => exercise === picked)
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
        <ErrorLine error={error} />
        {isChoice && (
          <div role="radiogroup" aria-label={isBack ? t.chooseBack : t.choose} className="grid grid-cols-2 gap-2">
            {steps.map((one) => (
              <Choice key={one.exercise} step={one} checked={picked === one.exercise} onPick={() => setPicked(one.exercise)} />
            ))}
          </div>
        )}
        {step && <Asks step={step} skill={skill} detail={detail.data!} isChoice={isChoice} isBack={isBack} onHowTo={() => setInfoOpen(true)} />}
        {picked &&
          change &&
          (takesPlace ? (
            <InPlaceOf from={move.from!} to={picked} change={change} isDoneToday={isDoneToday} />
          ) : (
            <Weekdays to={picked} skill={skill} picked={weekdays} onChange={setWeekdays} />
          ))}
      </div>
      <div className="flex flex-col gap-2 border-t p-4">
        {!online && <p className="text-muted-foreground">{all.offline.errors.needsConnection}</p>}
        <Button className="h-11" disabled={!online || busy || !isReady} onClick={() => void run(putInPlan)}>
          {t.putInPlan}
        </Button>
      </div>
      {picked && <ExerciseInfo libraryId={picked} have={exercises ?? []} onAdded={exercisesRead.reload} open={infoOpen} onOpenChange={setInfoOpen} />}
    </>
  )
}

/** One of the steps to choose from. */
function Choice({ step, checked, onPick }: { step: StepAnswer; checked: boolean; onPick: () => void }) {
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
 * What the step asks for (one to choose shows its target itself), what usually comes first and is still open (going back,
 * one has been past that), and the way to how it is done.
 */
function Asks(props: { step: StepAnswer; skill: Skill; detail: SkillDetail; isChoice: boolean; isBack: boolean; onHowTo: () => void }) {
  const { step, skill, detail, isChoice, isBack, onHowTo } = props
  const t = useT().skills
  const isFirst = step.level === 1
  const open = detail.needs.filter((need) => !need.met && (need.before === step.exercise || (isFirst && need.before === null)))
  return (
    <div className="flex flex-col items-start gap-2">
      {!isChoice && (
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-xs text-muted-foreground">{t.target}</span>
          <span className="text-base font-semibold tabular-nums">{targetText(step.target, step.exercise)}</span>
          <span className="text-xs text-muted-foreground">{step.exercise === skill.goal ? t.once : t.twice}</span>
        </p>
      )}
      {!isBack && open.length > 0 && (
        <p className="text-muted-foreground">
          {t.sheet.openNeeds(open.map(({ exercise, target }) => `${exerciseName(exercise)} ${targetText(target, exercise)}`).join(', '))}
        </p>
      )}
      <Button variant="link" className="h-auto min-h-7 max-w-full p-0 text-left whitespace-normal" onClick={onHowTo}>
        <Info /> {t.sheet.howTo(exerciseName(step.exercise))}
      </Button>
    </div>
  )
}

/** The reps or seconds a new step is planned with: "6–10 s per side". */
function repsText(exercise: string, perSide: string) {
  const { target } = stepOf(exercise)!.step
  return `${plannedReps(target, countsSeconds(exercise) ? 'seconds' : 'reps')}${libraryExercise(exercise)?.perSide ? ` ${perSide}` : ''}`
}

/** The days on which the step takes the place of the one before, with what is planned then, and from when. */
function InPlaceOf(props: { from: string; to: string; change: ReturnType<typeof movedIn>; isDoneToday: boolean }) {
  const { from, to, change, isDoneToday } = props
  const all = useT()
  const t = all.skills.sheet
  const reps = repsText(to, all.setup.library.perSide)
  return (
    <section aria-label={t.inPlaceOf(exerciseName(from))} className="flex flex-col gap-1.5">
      <h3 className="font-medium">{t.inPlaceOf(exerciseName(from))}</h3>
      <ul className="divide-y rounded-lg border">
        {change.replaced.map((entry) => (
          <li key={entry.id} className="flex min-h-10 items-center justify-between gap-3 px-3">
            <span>{weekdayName(entry.weekday)}</span>
            <span className="font-medium tabular-nums">{entry.sets ? `${entry.sets} × ${reps}` : reps}</span>
          </li>
        ))}
        {change.dropped.map((entry) => (
          <li key={entry.id} className="flex min-h-10 items-center justify-between gap-3 px-3">
            <span>{weekdayName(entry.weekday)}</span>
            <span className="text-muted-foreground">{t.already}</span>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">{isDoneToday ? t.fromTomorrow(exerciseName(from)) : t.fromToday}</p>
    </section>
  )
}

/** For a step with none to take the place of: the days to train it on. */
function Weekdays({ to, skill, picked, onChange }: { to: string; skill: Skill; picked: number[]; onChange: (weekdays: number[]) => void }) {
  const all = useT()
  const t = all.skills.sheet
  const { sets } = stepOf(to)!.step.target
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 font-medium">{t.whichDays}</legend>
      <div className="grid grid-cols-7 gap-1">
        {[1, 2, 3, 4, 5, 6, 7].map((weekday) => {
          const isPicked = picked.includes(weekday)
          return (
            <label
              key={weekday}
              className={cn(
                'flex h-11 cursor-pointer items-center justify-center rounded-lg border text-[13px] select-none has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                isPicked && 'border-primary bg-primary font-medium text-primary-foreground',
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                aria-label={weekdayName(weekday)}
                checked={isPicked}
                onChange={() => onChange(isPicked ? picked.filter((day) => day !== weekday) : [...picked, weekday].sort())}
              />
              <span aria-hidden>{weekdayName(weekday, 'short')}</span>
            </label>
          )
        })}
      </div>
      <p className="text-muted-foreground">{t.eachTime(`${sets} × ${repsText(to, all.setup.library.perSide)}`)}</p>
      {skill.straightArm && <p className="text-muted-foreground">{all.skills.caution.short}</p>}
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
