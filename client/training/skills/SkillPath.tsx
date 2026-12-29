// The way to a skill on its page (SkillPage.tsx), from top to bottom: what usually comes first (another skill's goal leads
// to that skill), then its steps, level by
// level, with a marker each (reached, where one is, still ahead) on a line that is solid as far as one has come. The step
// one is on stands out as a card with its target and best session; two to choose from stand side by side.
import { Check, ChevronRight, Circle, CircleCheck, Flag, Info, ListChecks, Trophy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { NeedAnswer, SkillDetail, StepAnswer } from '../../../shared/training/skills/answers.ts'
import { nextOf, previousOf, skillOf, skillOfGoal, stepOf } from '../../../shared/training/skills/graph.ts'
import { formatWeekdayShort } from '../../common/dates.ts'
import { useT } from '../../i18n/index.ts'
import type { Exercise } from '../types.ts'
import { openSkill } from './open-skill.ts'
import { amountText, countsSeconds, exerciseName, reachedByText, skillName, targetText, weekdaysText } from './skill-text.ts'

/** What the marker of a level shows: the goal once reached, a level behind one, the one in hand, one ahead. */
type Mark = 'won' | 'behind' | 'here' | 'ahead'

export function SkillPath(props: {
  skill: SkillDetail
  exercises: Exercise[]
  onInfo: (exercise: string) => void // how one is done
  onOpen: (step: StepAnswer) => void // a step one is not on
  onMove?: (to: string[], from?: string) => void // from the step one is on; missing while the skill isn't followed
}) {
  const { skill, exercises, onInfo, onOpen, onMove } = props
  const t = useT().skills
  const goal = skillOf(skill.id)?.goal
  const needsOf = (before: string | null) => skill.needs.filter((need) => need.before === before)
  const first = needsOf(null)
  const levels = Array.from({ length: skill.levels }, (_, i) => skill.steps.filter((step) => step.level === i + 1))

  function markOf(steps: StepAnswer[]): Mark {
    if (steps.some((step) => step.exercise === goal && step.state === 'reached')) return 'won'
    if (steps.some((step) => step.exercise === skill.step)) return 'here'
    return steps.some((step) => step.state !== 'open') ? 'behind' : 'ahead'
  }
  const marks = levels.map(markOf)
  // (Missing in an answer saved on the phone before there was one.)
  const reachedBy = skill.reachedBy && reachedByText(skill.reachedBy)
  const begun = skill.steps.some((step) => step.state !== 'open')
  // Another skill to come first is said until a step is behind one: whoever got that far without it can do without.
  const isPast = skill.steps.some(({ state }) => state === 'reached' || state === 'passed')
  const openSkills = isPast ? [] : first.flatMap((need) => (need.met ? [] : (skillOfGoal(need.exercise)?.id ?? [])))

  return (
    <Card>
      <CardHeader className="flex items-baseline justify-between gap-2">
        <h2 className="font-heading text-base font-semibold">{t.way}</h2>
        {skill.done ? (
          <span className="flex items-center gap-1 text-sm font-medium text-success">
            <CircleCheck className="size-4 shrink-0" aria-hidden /> {t.goalReached}
          </span>
        ) : (
          <span className="text-sm text-muted-foreground tabular-nums">{t.stepOf(skill.level, skill.levels)}</span>
        )}
      </CardHeader>
      <CardContent>
        {/* Said in the goal's card, or here while one is on an easier step. */}
        {reachedBy && skill.step !== goal && <p className="mb-4 text-xs text-muted-foreground">{reachedBy}</p>}
        <ol className="flex flex-col">
          {first.length > 0 && (
            <Level mark={first.every((need) => need.met) ? 'behind' : 'ahead'} solid={begun}>
              {openSkills.length > 0 ? (
                <h3 className="flex min-h-7 flex-wrap items-center gap-x-2 font-medium">
                  {t.needs.first(openSkills.map(skillName))} <span className="text-sm font-normal text-muted-foreground">{t.needs.startAnyway}</span>
                </h3>
              ) : (
                <h3 className="flex min-h-7 items-center text-sm font-medium text-muted-foreground">{t.needs.title}</h3>
              )}
              <ul className="flex flex-col">
                {first.map((need) => (
                  <NeedRow key={need.exercise} need={need} onOpen={() => onInfo(need.exercise)} />
                ))}
              </ul>
            </Level>
          )}
          {levels.map((steps, i) => {
            const current = steps.find((step) => step.exercise === skill.step)
            const others = steps.filter((step) => step !== current)
            return (
              <Level
                key={i}
                mark={marks[i]}
                number={i + 1}
                goal={i === levels.length - 1}
                last={i === levels.length - 1}
                solid={marks.slice(i + 1).some((mark) => mark !== 'ahead')}
              >
                {steps.length > 1 && <h3 className="mb-1 flex min-h-7 items-center text-sm font-medium text-muted-foreground">{t.oneIsEnough}</h3>}
                {current && (
                  <CurrentStep
                    step={current}
                    eyebrow={current.exercise === goal && skill.done ? t.goalReached : begun ? t.youAreHere : t.startHere}
                    won={current.exercise === goal && skill.done}
                    reachedBy={current.exercise === goal ? reachedBy : null}
                    goal={current.exercise === goal}
                    needs={needsOf(current.exercise)}
                    name={exercises.find((exercise) => exercise.id === current.exerciseId)?.name}
                    onOpen={() => onInfo(current.exercise)}
                    onMove={onMove}
                  />
                )}
                <div className={cn(others.length > 1 && 'grid grid-cols-2 gap-2', current && others.length > 0 && 'mt-2')}>
                  {others.map((step) => (
                    <OtherStep key={step.exercise} step={step} needs={needsOf(step.exercise)} tile={steps.length > 1} onOpen={() => onOpen(step)} />
                  ))}
                </div>
              </Level>
            )
          })}
        </ol>
        <div className="mt-4 flex flex-col gap-1.5 border-t pt-3 text-xs text-muted-foreground">
          {skillOf(skill.id)?.straightArm && <p>{t.caution.short}</p>}
          <p>{t.targetsNote}</p>
        </div>
      </CardContent>
    </Card>
  )
}

/** A stop on the way: its marker, the line on to the next (solid when one has come further), and what is there. */
function Level(props: { mark: Mark; number?: number; goal?: boolean; last?: boolean; solid?: boolean; children: React.ReactNode }) {
  const { mark, number, goal, last, solid } = props
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {!last && <span aria-hidden className={cn('absolute top-8 bottom-1 left-[13px] border-l-2', solid ? 'border-success' : 'border-dashed')} />}
      <span
        aria-hidden
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold tabular-nums [&_svg]:size-4',
          (mark === 'behind' || mark === 'won') && 'border-success bg-success text-success-foreground',
          mark === 'here' && 'border-primary bg-primary text-primary-foreground',
          mark === 'ahead' && 'text-muted-foreground',
        )}
      >
        {mark === 'won' ? <Trophy /> : mark === 'behind' ? <Check strokeWidth={3} /> : goal ? <Flag /> : (number ?? <ListChecks />)}
      </span>
      <div className="min-w-0 flex-1">{props.children}</div>
    </li>
  )
}

/** One of what usually comes first: tapped, how it is done, or the skill whose goal it is. */
function NeedRow({ need, onOpen }: { need: NeedAnswer; onOpen: () => void }) {
  const t = useT()
  const name = exerciseName(need.exercise)
  const skill = skillOfGoal(need.exercise)
  const target = targetText(need.target, need.exercise)
  // First what is on the screen, so that it can be tapped by voice; then what is not.
  const label = [`${skill ? name : t.exercises.info.about(name)} ${target}`, need.met ? t.skills.needs.met : t.skills.needs.open]
  if (skill && skillName(skill.id) !== name) label.push(t.skills.needs.skill(skillName(skill.id)))
  return (
    <li>
      <button
        type="button"
        aria-label={label.join(', ')}
        className="flex min-h-11 w-full items-center gap-2 rounded-md text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={() => (skill ? openSkill(skill.id) : onOpen())}
      >
        {need.met ? (
          <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />
        ) : (
          <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <span className="min-w-0 flex-1">{name}</span>
        <span className="shrink-0 text-muted-foreground tabular-nums">{target}</span>
        {skill && <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
      </button>
    </li>
  )
}

/** A step one is not on: its target, and what it says of the way (reached, behind one). */
function OtherStep({ step, needs, tile, onOpen }: { step: StepAnswer; needs: NeedAnswer[]; tile: boolean; onOpen: () => void }) {
  const t = useT().skills
  const { ofSkills, others } = splitNeeds(needs)
  return (
    <div className={cn(tile && 'flex flex-col rounded-lg border')}>
      <button
        type="button"
        className={cn(
          'flex min-h-11 w-full gap-1 rounded-md text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
          tile ? 'flex-1 p-2.5' : 'items-center',
        )}
        onClick={onOpen}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium hyphens-auto wrap-break-word">{exerciseName(step.exercise)}</span>
          <span className="text-muted-foreground tabular-nums">
            <span>{targetText(step.target, step.exercise)}</span>
            <span className={cn(step.state === 'open' ? 'sr-only' : tile ? 'block' : "before:content-['_·_']", step.state === 'reached' && 'text-success')}>
              {t.states[step.state]}
            </span>
          </span>
          {others.length > 0 && <span className="text-xs text-muted-foreground">{t.needs.ofStep(needsText(others, t))}</span>}
        </span>
        {!tile && <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
      </button>
      {ofSkills.map((need) => (
        <SkillNeed key={need.exercise} need={need} inset={tile} />
      ))}
    </div>
  )
}

/** Those that are the goal of another skill, which a tap opens, and the rest. */
function splitNeeds(needs: NeedAnswer[]) {
  const isOfSkill = ({ exercise }: NeedAnswer) => !!skillOfGoal(exercise)
  return { ofSkills: needs.filter(isOfSkill), others: needs.filter((need) => !isOfSkill(need)) }
}

/** What a step asks for first, where that is another skill's goal: opens that skill. */
function SkillNeed({ need, inset }: { need: NeedAnswer; inset?: boolean }) {
  const t = useT().skills
  return (
    <button
      type="button"
      className={cn(
        'flex min-h-11 w-full items-center gap-1 rounded-md text-left text-xs text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
        inset && 'px-2.5',
      )}
      onClick={() => openSkill(skillOfGoal(need.exercise)!.id)}
    >
      <span className="min-w-0 flex-1">{t.needs.ofStep(needsText([need], t))}</span>
      <ChevronRight className="size-4 shrink-0" aria-hidden />
    </button>
  )
}

const needsText = (needs: NeedAnswer[], t: ReturnType<typeof useT>['skills']) =>
  needs.map(({ exercise, target, met }) => t.needs.one(exerciseName(exercise), targetText(target, exercise), met)).join(', ')

/** The step one is on, or starts with: its target, the best session against it, and its days in the plan. */
function CurrentStep(props: {
  step: StepAnswer
  eyebrow: string
  won: boolean // the goal, reached
  reachedBy?: string | null // by what, unless its own sets say so
  goal: boolean
  needs: NeedAnswer[]
  name?: string // what the person calls theirs
  onOpen: () => void
  onMove?: (to: string[], from?: string) => void
}) {
  const { step, eyebrow, won, goal, needs, onOpen } = props
  const all = useT()
  const t = all.skills
  const name = exerciseName(step.exercise)
  const target = targetText(step.target, step.exercise)
  const best = step.best && bestSets(step.best.amounts, step.target.sets)
  const { ofSkills, others } = splitNeeds(needs)
  return (
    <div aria-current="step" className={cn('flex flex-col gap-3 rounded-xl p-3 ring-1', won ? 'bg-success/10 ring-success/40' : 'shadow-sm ring-primary/45')}>
      <div>
        <p className={cn('flex items-center gap-2 text-[11px] font-bold tracking-wider uppercase', won ? 'text-success' : 'text-primary')}>
          {eyebrow}
          {!won && step.state === 'reached' && (
            <span className="flex items-center gap-1 text-success">
              <CircleCheck className="size-3.5" aria-hidden /> {t.states.reached}
            </span>
          )}
        </p>
        {props.reachedBy && <p className="mt-1 text-xs text-muted-foreground">{props.reachedBy}</p>}
        <button
          type="button"
          className="-mb-1.5 min-h-11 py-1.5 text-left text-base leading-snug font-semibold outline-none focus-visible:underline"
          aria-label={all.exercises.info.about(name)}
          onClick={onOpen}
        >
          {name} <Info className="mb-0.5 inline size-4 text-muted-foreground" aria-hidden />
        </button>
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-xs text-muted-foreground">{t.target}</span>
        <span className="text-base font-semibold tabular-nums">{target}</span>
        <span className="text-xs text-muted-foreground">{goal ? t.once : t.twice}</span>
      </p>
      {!step.tracked ? (
        <p className="text-muted-foreground">{t.notTracked(props.name ?? name, countsSeconds(step.exercise))}</p>
      ) : best ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">{t.best(formatWeekdayShort(step.best!.date))}</p>
          <ul className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.max(best.length, 3)}, minmax(0, 1fr))` }}>
            {best.map((amount, i) => (
              <SetAgainstTarget key={i} amount={amount} step={step} />
            ))}
          </ul>
        </div>
      ) : (
        // (A goal reached without one: by hand, or with something harder.)
        !won && <p className="text-muted-foreground">{t.nothingYet}</p>
      )}
      {others.length > 0 && <p className="text-xs text-muted-foreground">{t.needs.ofStep(needsText(others, t))}</p>}
      {ofSkills.map((need) => (
        <SkillNeed key={need.exercise} need={need} />
      ))}
      <p className="text-xs text-muted-foreground">{step.planned.length ? t.planned(weekdaysText(step.planned)) : t.notPlanned}</p>
      {props.onMove && <Moves step={step} onMove={props.onMove} />}
    </div>
  )
}

/** The best sets of a session, as many as a target asks for, in the order they were done. */
function bestSets(amounts: readonly number[], sets: number) {
  const best = amounts.map((amount, i) => ({ amount, i })).sort((a, b) => b.amount - a.amount || a.i - b.i)
  return best
    .slice(0, sets)
    .sort((a, b) => a.i - b.i)
    .map(({ amount }) => amount)
}

/** A set of the best session as a tile, filled as far as it came to the target. */
function SetAgainstTarget({ amount, step }: { amount: number; step: StepAnswer }) {
  const t = useT().skills
  const enough = amount >= step.target.amount
  return (
    <li
      aria-label={t.ofTarget(amount, amountText(step.target.amount, step.exercise))}
      className={cn(
        'flex min-h-10 flex-col justify-between gap-1 overflow-hidden rounded-lg border pt-2 text-center',
        enough && 'border-success/30 bg-success/10',
      )}
    >
      <span className="text-[13px] font-semibold tabular-nums">{amountText(amount, step.exercise)}</span>
      <span className="h-1 bg-border/60">
        <span
          className={cn('block h-full', enough ? 'bg-success' : 'bg-primary')}
          style={{ width: `${Math.min(100, (amount / step.target.amount) * 100)}%` }}
        />
      </span>
    </li>
  )
}

/** Where one can go from the step one is on: into the plan with it first, then to the next one or one back. */
function Moves({ step, onMove }: { step: StepAnswer; onMove: (to: string[], from?: string) => void }) {
  const t = useT().skills.actions
  const { skill } = stepOf(step.exercise)!
  if (!step.planned.length)
    return (
      <Button className="h-11" onClick={() => onMove([step.exercise])}>
        {t.putInPlan}
      </Button>
    )
  const next = nextOf(skill, step.exercise)
  const previous = previousOf(skill, step.exercise)
  if (!next.length && !previous.length) return null
  return (
    <div className="flex flex-wrap gap-2">
      {next.length > 0 && (
        // It stands out once the target is reached, and where only the person can tell.
        <Button variant={step.state === 'reached' || !step.tracked ? 'default' : 'outline'} className="h-11 flex-1" onClick={() => onMove(next, step.exercise)}>
          {t.next}
        </Button>
      )}
      {previous.length > 0 && (
        <Button variant="ghost" className="h-11 flex-1 text-muted-foreground" onClick={() => onMove(previous, step.exercise)}>
          {t.back}
        </Button>
      )}
    </div>
  )
}
