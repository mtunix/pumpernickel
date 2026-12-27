import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, Scale, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { formatShortDayOrDate } from '../common/dates.ts'
import { useFocusWhenLost } from '../common/focus.ts'
import { getT, useT } from '../i18n/index.ts'
import type { GoalForecast, WeightInfo } from '../energy/nutrition-types.ts'
import {
  formatNumber,
  formatWeight,
  formatWeightPerWeek,
  getUnits,
  inputNumber,
  kgToShown,
  parseNumber,
  shownToKg,
  type UnitSystem,
  useUnits,
  weightUnit,
} from '../common/units.ts'

/** A body weight: "80.2 kg", "176.8 lb". */
const weight1 = (kg: number, units: UnitSystem) => formatWeight(kg, units, { fixed: true })
/** A change of weight: "+0.4 kg", "−0.9 lb". */
const change1 = (kg: number, units: UnitSystem) => formatWeight(kg, units, { fixed: true, signed: true })

/** "−0.42 kg/week → around 3 Jan" (with the year when it isn't the year of from), or why there is no date. */
function forecast(pace: { kgPerWeek: number; date: string | null }, from: string, units: UnitSystem) {
  const t = getT().today.weight
  const perWeek = formatWeightPerWeek(pace.kgPerWeek, units)
  if (pace.date) return t.arrival(perWeek, formatShortDayOrDate(pace.date, from))
  return pace.kgPerWeek === 0 ? t.maintain : t.notHeadingThere(perWeek)
}

/** The goal weight's distance and when it is reached at the trend and at the planned pace, as of date. */
export function goalLines(goal: GoalForecast, date: string, units: UnitSystem = getUnits()) {
  const t = getT().today.weight
  if (goal.reached) return [t.goalReached(weight1(goal.goalKg, units)), t.switchToMaintain]
  const water = goal.waterToComeKg ?? 0
  return [
    t.goalToGo(weight1(goal.goalKg, units), weight1(Math.abs(goal.toGoKg), units)),
    t.trendAndPlan(goal.trend ? forecast(goal.trend, date, units) : t.trendNeeds, forecast(goal.plan, date, units)),
    ...(Math.abs(water) >= 0.1 ? [(water > 0 ? t.waterToCome : t.waterToGo)(weight1(Math.abs(water), units))] : []),
  ]
}

/** "Creatine water ≈ 0.9 kg · without it 79.3 kg, −0.4 kg per week", or nothing while there is none to speak of. */
function WaterLine({ weight }: { weight: WeightInfo }) {
  const t = useT().today.weight
  const units = useUnits()
  const water = weight.water
  if (!water || (water.kg < 0.05 && (water.changeKg === null || Math.abs(water.changeKg - (weight.changeKg ?? 0)) < 0.05))) return null
  return (
    <span aria-label={t.water} className="w-full text-sm text-muted-foreground">
      {t.waterIncluded(weight1(water.kg, units))}
      <span className="font-medium text-foreground tabular-nums">{weight1(water.withoutKg, units)}</span>
      {water.changeKg !== null && t.waterPerWeek(change1(water.changeKg, units))}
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
  const t = useT().today.weight
  const units = useUnits()
  const weighIn = weight?.weighIn ?? null
  const [open, setOpen] = useState(false)
  const [openOn, setOpenOn] = useState(props.date)
  if (openOn !== props.date) {
    setOpenOn(props.date) // a new date starts folded again
    setOpen(false)
  }
  const folded = !!props.done && !open && weight !== null

  // The form starts afresh with each weigh-in saved or deleted, and the card may fold: the focus goes on to the button
  // that is there then.
  const card = useRef<HTMLDivElement>(null)
  const button = () => card.current?.querySelector<HTMLElement>('[data-slot=card-content]:not([hidden]) button')
  const whenFocusLost = useFocusWhenLost()
  useLayoutEffect(() => {
    if (folded && document.activeElement?.closest('[data-slot=card-content][hidden]')) button()?.focus({ preventScroll: true })
  }, [folded])
  async function change(request: Promise<boolean>) {
    whenFocusLost(button)
    if (!(await request)) whenFocusLost()
  }
  return (
    <Card ref={card}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        {props.done && weight && (
          <CardAction>
            <Button variant="ghost" size="icon-sm" aria-label={open ? t.fold : t.show} aria-expanded={open} onClick={() => setOpen(!open)}>
              <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      {folded && (
        <CardContent>
          <button type="button" className="flex w-full flex-wrap items-baseline gap-x-2 text-left" onClick={() => setOpen(true)}>
            <span className="text-lg font-semibold tabular-nums">{weight1(weight!.kg, units)}</span>
            <span className="text-sm text-muted-foreground">
              <span className="text-success">{t.weighedIn(weighIn !== null ? weight1(weighIn, units) : '')}</span>
              {props.summary && ` · ${props.summary}`}
            </span>
          </button>
        </CardContent>
      )}
      <CardContent className="flex flex-col gap-3" hidden={folded}>
        {weight ? (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-2xl font-semibold tabular-nums">{weight1(weight.kg, units)}</span>
            <span className="text-sm text-muted-foreground">
              {t.average(weight.asOf !== props.date ? formatShortDayOrDate(weight.asOf, props.date) : undefined)}
            </span>
            {weight.fewDataPoints && <Badge variant="secondary">{t.fewDataPoints}</Badge>}
            {weight.changeKg !== null && weight.changePct !== null && (
              <span className="w-full text-sm text-muted-foreground">
                {t.perWeek(change1(weight.changeKg, units), formatNumber(weight.changePct, { fixed: true, signed: true }))}
              </span>
            )}
            <WaterLine weight={weight} />
            {props.goal && (
              <p aria-label={t.goalWeight} className="w-full text-sm">
                {goalLines(props.goal, props.date, units).map((line, i) => (
                  <span key={i} className={i === 0 ? 'block font-medium' : 'block text-muted-foreground'}>
                    {line}
                  </span>
                ))}
              </p>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground">{t.noWeighIns}</p>
        )}
        {/* key: a new date, a saved weigh-in or other units start the field afresh (never lb under "kg") */}
        <WeighInForm
          key={`${props.date}-${weighIn}-${units}`}
          weighIn={weighIn}
          onSave={(kg) => change(props.onSave(kg))}
          onDelete={() => change(props.onDelete())}
        />
        {props.children}
      </CardContent>
    </Card>
  )
}

function WeighInForm(props: { weighIn: number | null; onSave: (kg: number) => void; onDelete: () => void }) {
  const t = useT().today.weight
  const units = useUnits()
  const unit = weightUnit(units)
  // as typed: in lb the exact kg is stored, so 185 lb shows as 185 again
  const shown = props.weighIn === null ? '' : inputNumber(kgToShown(props.weighIn, units), 2)
  const [value, setValue] = useState(shown)

  function submit(event: React.FormEvent) {
    event.preventDefault()
    // left as shown it stays exact: 84 kg are 185.19 lb, which would be 84.0008 kg
    const same = props.weighIn !== null && parseNumber(value) === parseNumber(shown)
    props.onSave(same ? props.weighIn! : shownToKg(parseNumber(value), units))
  }

  return (
    <form className="flex gap-2" onSubmit={submit}>
      <Input
        aria-label={t.field(unit)}
        placeholder={t.field(unit)}
        inputMode="decimal"
        className="flex-1"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        pattern="\d{2,3}([.,]\d{1,2})?"
        required
      />
      <Button type="submit" variant="outline">
        <Scale /> {props.weighIn === null ? t.weighIn : t.update}
      </Button>
      {props.weighIn !== null && (
        <Button type="button" variant="ghost" size="icon" className="text-muted-foreground" aria-label={t.delete} onClick={props.onDelete}>
          <Trash2 />
        </Button>
      )}
    </form>
  )
}
