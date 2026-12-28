// The starter plans' second step (StarterPlans.tsx): the days the picked one goes on, the days to climb and how long
// (shared/training/starter/week.ts), with the week that gives.
import { useEffect, useId, useRef } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { weekdayName } from '../common/dates.ts'
import { useT } from '../i18n/index.ts'
import { equipmentOf, type StarterTemplate } from '../../shared/training/starter/templates.ts'
import { arranged, isWeekFor, type StarterWeek, weekdays, weekOf } from '../../shared/training/starter/week.ts'

/** The lengths of a climbing session to pick from; another one is typed into the plan afterwards. */
const sessionMinutes = [60, 90, 120, 150, 180]

const chip = (on: boolean) =>
  cn(
    'h-10 rounded-md border text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
    on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
  )

/** The picked plan's days to change; children (what went wrong) come above its button. */
export function StarterWeekStep(props: {
  template: StarterTemplate
  week: StarterWeek
  onChange: (week: StarterWeek) => void
  onBack: () => void
  busy: boolean
  onUse: () => void
  children?: React.ReactNode
}) {
  const { template, week } = props
  const { climbing } = week
  const all = useT()
  const t = all.setup.starter
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true }) // (the button tapped went with the plans)
    heading.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  const workouts = weekOf(template).days.length
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h3 ref={heading} tabIndex={-1} className="scroll-mt-20 font-medium outline-none">
          {template.name}
        </h3>
        <p className="text-sm text-muted-foreground">{t.daysHint}</p>
      </div>
      <WeekdayChips
        label={t.trainingDays}
        hint={week.days.length === workouts ? t.workouts(workouts) : t.pickDays(workouts, week.days.length)}
        missing={week.days.length !== workouts}
        picked={week.days}
        onChange={(days) => props.onChange({ ...week, days })}
      />
      {climbing && (
        <>
          <WeekdayChips
            label={t.climbingDays}
            hint={climbing.days.length ? t.climbingHint : t.pickClimbing}
            missing={!climbing.days.length}
            picked={climbing.days}
            onChange={(days) => props.onChange({ ...week, climbing: { ...climbing, days } })}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t.sessionLength}</span>
            <div role="radiogroup" aria-label={t.sessionLength} className="grid grid-cols-5 gap-1">
              {sessionMinutes.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  role="radio"
                  aria-checked={climbing.minutes === minutes}
                  aria-label={t.minutes(minutes)}
                  className={chip(climbing.minutes === minutes)}
                  onClick={() => props.onChange({ ...week, climbing: { ...climbing, minutes } })}
                >
                  {minutes}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      <div className="rounded-lg border bg-background px-3 py-2.5">
        <WeekPreview template={{ ...template, days: arranged(template, week) }} />
      </div>
      {props.children}
      <div className="flex gap-2">
        <Button variant="outline" className="h-11" disabled={props.busy} onClick={props.onBack}>
          <ChevronLeft /> {all.common.back}
        </Button>
        <Button className="h-11 flex-1" disabled={props.busy || !isWeekFor(template, week)} onClick={props.onUse}>
          {t.use}
        </Button>
      </div>
    </div>
  )
}

/** The seven weekdays, each on or off; missing: the hint says what is still to pick. */
function WeekdayChips(props: { label: string; hint: string; missing: boolean; picked: number[]; onChange: (days: number[]) => void }) {
  const hint = useId()
  const toggled = (day: number) => weekdays.filter((d) => (d === day) !== props.picked.includes(d))
  return (
    <div role="group" aria-label={props.label} aria-describedby={hint} className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{props.label}</span>
      <div className="grid grid-cols-7 gap-1">
        {weekdays.map((day) => (
          <button
            key={day}
            type="button"
            aria-pressed={props.picked.includes(day)}
            aria-label={weekdayName(day)}
            className={chip(props.picked.includes(day))}
            onClick={() => props.onChange(toggled(day))}
          >
            {weekdayName(day, 'short')}
          </button>
        ))}
      </div>
      <span id={hint} role="status" className={cn('text-xs', props.missing ? 'font-medium text-destructive' : 'text-muted-foreground')}>
        {props.hint}
      </span>
    </div>
  )
}

/** A plan's days: "Mon Full body A: Back squat, Bench press, …", a day of one exercise by its name alone; and what they need. */
export function WeekPreview({ template }: { template: StarterTemplate }) {
  const { exercises, setup } = useT()
  const needs = equipmentOf(template).map((id) => exercises.info.equipment[id])
  return (
    <div className="flex flex-col gap-2 text-xs">
      <ul aria-label={setup.starter.week(template.name)} className="flex flex-col gap-1">
        {template.days.map((day) => (
          <li key={day.weekday} className="flex gap-2">
            <span className="w-8 shrink-0 font-medium">{weekdayName(day.weekday, 'short')}</span>
            <span className="text-muted-foreground">
              {day.entries.length === 1 && day.entries[0].exercise === day.name ? (
                <span className="text-foreground">{day.name}</span>
              ) : (
                <>
                  <span className="text-foreground">{day.name}:</span> {day.entries.map((entry) => entry.exercise).join(', ')}
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">{setup.starter.needs(needs.join(', '))}</p>
    </div>
  )
}
