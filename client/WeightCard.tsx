import { useState } from 'react'
import { ChevronDown, Scale, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { formatShortDay } from './dates.ts'
import type { GoalForecast, WeightInfo } from './nutrition-types.ts'

const kg1 = (kg: number) => kg.toFixed(1)
const signed = (value: number, digits: number) => `${value > 0 ? '+' : value < 0 ? '−' : '±'}${Math.abs(value).toFixed(digits)}`

/** "3 Jan", with the year when it isn't the year of from. */
function arrivalDay(date: string, from: string) {
  return date.slice(0, 4) === from.slice(0, 4) ? formatShortDay(date) : `${formatShortDay(date)} ${date.slice(0, 4)}`
}

/** "−0.42 kg/week → around 3 Jan", or why there is no date. */
function forecast(pace: { kgPerWeek: number; date: string | null }, from: string) {
  const perWeek = `${signed(pace.kgPerWeek, 2)} kg/week`
  if (pace.date) return `${perWeek} → around ${arrivalDay(pace.date, from)}`
  return pace.kgPerWeek === 0 ? 'maintain' : `${perWeek}, not heading there`
}

/** The goal weight's distance and when it is reached at the trend and at the planned pace, as of date. */
export function goalLines(goal: GoalForecast, date: string) {
  if (goal.reached) return [`Goal ${kg1(goal.goalKg)} kg reached.`, 'Switch the goal to maintain in your profile when you want to stay there.']
  const water = goal.waterToComeKg ?? 0
  return [
    `Goal ${kg1(goal.goalKg)} kg: ${kg1(Math.abs(goal.toGoKg))} kg to go.`,
    `Trend: ${goal.trend ? forecast(goal.trend, date) : 'needs 14 days of weigh-ins'}. Plan: ${forecast(goal.plan, date)}.`,
    ...(Math.abs(water) >= 0.1
      ? [`The dates allow for ${kg1(Math.abs(water))} kg creatine water still ${water > 0 ? 'to come' : 'to go'}.`]
      : []),
  ]
}

/** "Creatine water ≈ 0.9 kg · without it 79.3 kg, −0.4 kg per week", or nothing while there is none to speak of. */
function WaterLine({ weight }: { weight: WeightInfo }) {
  const water = weight.water
  if (!water || (water.kg < 0.05 && (water.changeKg === null || Math.abs(water.changeKg - (weight.changeKg ?? 0)) < 0.05))) return null
  return (
    <span aria-label="Creatine water" className="w-full text-sm text-muted-foreground">
      Incl. ≈ {kg1(water.kg)} kg creatine water · without it{' '}
      <span className="font-medium text-foreground tabular-nums">{kg1(water.withoutKg)} kg</span>
      {water.changeKg !== null && `, ${signed(Math.round(water.changeKg * 10) / 10, 1)} kg per week`}
    </span>
  )
}

/**
 * Current (7-day) weight with the week's change, and the weigh-in of the shown date. With `done` (weighed in and the
 * waist measured lately) it folds to one line, `summary`; a tap opens it again (until the date changes).
 */
export function WeightCard(props: {
  date: string
  weight: WeightInfo | null
  goal?: GoalForecast | null
  done?: boolean
  summary?: string // the folded line after the weight, e.g. "waist 81 cm, Sat 21 Nov"
  onSave: (kg: number) => Promise<boolean>
  onDelete: () => Promise<boolean>
  children?: React.ReactNode // below the weigh-in (the waist entry)
}) {
  const { weight } = props
  const weighIn = weight?.weighIn ?? null
  const [open, setOpen] = useState(false)
  const [openOn, setOpenOn] = useState(props.date)
  if (openOn !== props.date) {
    setOpenOn(props.date) // a new date starts folded again
    setOpen(false)
  }
  const folded = !!props.done && !open && weight !== null
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Weight</h2>
        {props.done && weight && (
          <CardAction>
            <Button variant="ghost" size="icon-sm" aria-label={open ? 'Fold weight' : 'Show weight'} aria-expanded={open} onClick={() => setOpen(!open)}>
              <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      {folded && (
        <CardContent>
          <button type="button" className="flex w-full flex-wrap items-baseline gap-x-2 text-left" onClick={() => setOpen(true)} aria-label="Weight summary">
            <span className="text-lg font-semibold tabular-nums">{kg1(weight!.kg)} kg</span>
            <span className="text-sm text-muted-foreground">
              ✓ weighed in {weighIn !== null && `${kg1(weighIn)} kg`}
              {props.summary && ` · ${props.summary}`}
            </span>
          </button>
        </CardContent>
      )}
      <CardContent className="flex flex-col gap-3" hidden={folded}>
        {weight ? (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-2xl font-semibold tabular-nums">{kg1(weight.kg)} kg</span>
            <span className="text-sm text-muted-foreground">
              7-day average{weight.asOf !== props.date && ` until ${formatShortDay(weight.asOf)}`}
            </span>
            {weight.fewDataPoints && <Badge variant="secondary">few data points</Badge>}
            {weight.changeKg !== null && weight.changePct !== null && (
              <span className="w-full text-sm text-muted-foreground">
                {signed(weight.changeKg, 1)} kg ({signed(weight.changePct, 1)} %) per week
              </span>
            )}
            <WaterLine weight={weight} />
            {props.goal && (
              <p aria-label="Goal weight" className="w-full text-sm">
                {goalLines(props.goal, props.date).map((line, i) => (
                  <span key={i} className={i === 0 ? 'block font-medium' : 'block text-muted-foreground'}>
                    {line}
                  </span>
                ))}
              </p>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground">No weigh-ins yet.</p>
        )}
        {/* key: a new date or a saved weigh-in starts the field afresh */}
        <WeighInForm key={`${props.date}-${weighIn}`} weighIn={weighIn} onSave={props.onSave} onDelete={props.onDelete} />
        {props.children}
      </CardContent>
    </Card>
  )
}

function WeighInForm(props: {
  weighIn: number | null
  onSave: (kg: number) => Promise<boolean>
  onDelete: () => Promise<boolean>
}) {
  const [value, setValue] = useState(props.weighIn === null ? '' : String(props.weighIn))

  function submit(event: React.FormEvent) {
    event.preventDefault()
    props.onSave(Number(value.replace(',', '.')))
  }

  return (
    <form className="flex gap-2" onSubmit={submit}>
      <Input
        aria-label="Weigh-in (kg)"
        placeholder="Weigh-in (kg)"
        inputMode="decimal"
        className="flex-1"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        pattern="\d{2,3}([.,]\d{1,2})?"
        required
      />
      <Button type="submit" variant="outline">
        <Scale /> {props.weighIn === null ? 'Weigh in' : 'Update'}
      </Button>
      {props.weighIn !== null && (
        <Button type="button" variant="ghost" size="icon" className="text-muted-foreground" aria-label="Delete weigh-in" onClick={props.onDelete}>
          <Trash2 />
        </Button>
      )}
    </form>
  )
}
