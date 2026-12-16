import { useCallback, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Dumbbell, UserRound } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { ActivitiesCard } from './ActivitiesCard.tsx'
import { api } from './api.ts'
import { MondayCheckIn } from './CheckInCard.tsx'
import { NotLoaded } from './NotLoaded.tsx'
import { addDays, formatDay, formatShortDay } from './dates.ts'
import { useDayData } from './day-data.ts'
import { DiaryMeals } from './DiaryMeals.tsx'
import { SupplementsCard } from './SupplementsCard.tsx'
import type { Energy } from './nutrition-types.ts'
import { formatLength, getUnits } from './units.ts'
import { WaistEntry, type Waist } from './WaistEntry.tsx'
import { WeightCard } from './WeightCard.tsx'

export const formatKcal = (kcal: number) => Math.round(kcal).toLocaleString('en-GB')

/**
 * The Today screen: kcal left with macros and week, supplements, weight, meals, activities and a link to the training.
 * The day shown is `date` with `onDateChange` (the app keeps it in the URL), else its own, starting at today.
 */
export function TodayOverview(props: {
  today: string
  date?: string
  onDateChange?: (date: string) => void
  onOpenProfile: () => void
  onOpenSupplements?: () => void
  onOpenTraining: () => void
}) {
  const [ownDate, setOwnDate] = useState(props.today)
  const date = props.date ?? ownDate
  const setDate = props.onDateChange ?? setOwnDate
  // save: a refused change says why at the top; after any change the numbers load again.
  const { data: shown, failed, error, save, reload } = useDayData<Energy>(`/api/energy/${date}`)
  // The waist of the shown date, as the waist entry loaded it: the weight card folds once weighed in and measured lately.
  const [waist, setWaist] = useState<Waist>()
  const onWaist = useCallback((loaded: Waist) => setWaist(loaded), [])
  const waistOfDate = waist?.date === date ? waist : undefined
  const weighedIn = shown?.weight?.weighIn != null
  // Waist about weekly: measured in the 7 days up to the date. Not known yet: folded (the usual day), opens if not.
  const waistRecent = waistOfDate ? !!waistOfDate.last && waistOfDate.last.date >= addDays(date, -6) : true

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Alert variant="destructive" className="sticky top-16 z-10">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon-lg" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
          <ChevronLeft />
        </Button>
        <div className="flex flex-1 flex-col items-center">
          <h2 className="text-lg font-semibold">{formatDay(date)}</h2>
          {date === props.today ? (
            <p className="text-sm text-muted-foreground">Today</p>
          ) : (
            <Button variant="link" size="sm" className="h-5 px-0" onClick={() => setDate(props.today)}>
              Today
            </Button>
          )}
        </div>
        <Button variant="ghost" size="icon-lg" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>
          <ChevronRight />
        </Button>
      </div>

      {failed && <NotLoaded what="This day" onRetry={reload} />}

      {shown && !shown.ready && shown.missing.includes('profile') && (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold">Set up your profile</h2>
            <CardDescription>
              Your kcal target needs your sex, age, height and goal. Enter them once; you can change them any time.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={props.onOpenProfile}>
              <UserRound /> Set up profile
            </Button>
          </CardContent>
        </Card>
      )}
      {shown && !shown.ready && !shown.missing.includes('profile') && (
        <Card>
          <CardContent className="text-muted-foreground">Enter your weight below to see your kcal target.</CardContent>
        </Card>
      )}

      {date === props.today && <MondayCheckIn today={props.today} />}

      {shown?.ready && <Numbers energy={shown} />}

      {/* After the numbers have loaded, so the card doesn't jump down when they arrive. */}
      {(shown || failed) && <SupplementsCard date={date} save={save} onManage={() => props.onOpenSupplements?.()} />}

      {shown && (
        <WeightCard
          date={date}
          weight={shown.weight}
          goal={shown.ready ? shown.goalWeight : null}
          done={weighedIn && waistRecent}
          summary={waistOfDate?.last ? `waist ${formatLength(waistOfDate.last.cm, getUnits())}${waistOfDate.last.date !== date ? `, ${formatShortDay(waistOfDate.last.date)}` : ''}` : undefined}
          onSave={(kg) => save(api.put(`/api/weights/${date}`, { kg }))}
          onDelete={() => save(api.delete(`/api/weights/${date}`))}
        >
          <WaistEntry date={date} save={save} onLoaded={onWaist} />
        </WeightCard>
      )}

      <DiaryMeals date={date} onChange={reload} />

      {shown && <ActivitiesCard date={date} activities={shown.activities} save={save} />}

      <Button variant="outline" className="self-start" onClick={props.onOpenTraining}>
        <Dumbbell /> {date === props.today ? "Today's training" : 'Training'}
      </Button>
    </div>
  )
}

/** kcal left with the target, eaten and activities, the macros and the week; the base and nutrient limits fold away. */
function Numbers({ energy }: { energy: Extract<Energy, { ready: true }> }) {
  const [open, setOpen] = useState(false)
  const { eaten, macros, nutrients } = energy
  const over = energy.left < 0
  const exceeded = [
    eaten.sugar > nutrients.sugarMaxG && 'sugar',
    eaten.saturatedFat > nutrients.saturatedFatMaxG && 'sat. fat',
    eaten.salt > nutrients.saltMaxG && 'salt',
  ].filter((name) => name !== false)
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <p className={cn('text-4xl font-semibold tracking-tight tabular-nums', over && 'text-destructive')}>
              {formatKcal(Math.abs(energy.left))}
            </p>
            <p className="text-sm text-muted-foreground">{over ? 'kcal over today' : 'kcal left today'}</p>
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-right text-sm">
            <Figure label="Target" value={formatKcal(energy.target)} />
            <Figure label="Eaten" value={formatKcal(energy.eaten.kcal)} />
            <Figure label="Activities" value={`+${formatKcal(energy.creditedActivityKcal)}`} />
          </dl>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <MacroBar label="Protein" eaten={eaten.protein} target={macros.proteinG} />
          <MacroBar label="Carbs" eaten={eaten.carbs} target={macros.carbsG} />
          <MacroBar label="Fat" eaten={eaten.fat} target={macros.fatG} />
        </div>
        <div className="flex items-center gap-2 border-t pt-2">
          <p className="flex-1 text-sm" aria-label="This week">
            <span className="font-medium tabular-nums">
              {formatKcal(Math.abs(energy.week.left))} kcal {energy.week.left < 0 ? 'over' : 'left'} this week
            </span>
            <span className="text-muted-foreground">
              {' '}
              · {formatKcal(energy.week.eaten)} of {formatKcal(energy.week.target)}
            </span>
            {!open && exceeded.length > 0 && <span className="block font-medium text-destructive">Over the limit: {exceeded.join(', ')}</span>}
          </p>
          <Button variant="ghost" size="icon-sm" aria-label={open ? 'Hide details' : 'Show details'} aria-expanded={open} onClick={() => setOpen(!open)}>
            <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
          </Button>
        </div>
        {open && (
          <div className="-mt-2 flex flex-col gap-2 text-sm">
            <p className="text-muted-foreground">
              {macros.ratio.protein} % protein · {macros.ratio.carbs} % carbs · {macros.ratio.fat} % fat
            </p>
            <dl aria-label="Nutrients" className="grid grid-cols-2 gap-x-4 gap-y-1">
              <Nutrient label="Fibre" value={`${eaten.fibre} / ≥ ${nutrients.fibreMinG} g`} />
              <Nutrient label="Sugar" value={`${eaten.sugar} / ≤ ${nutrients.sugarMaxG} g`} warn={eaten.sugar > nutrients.sugarMaxG} />
              <Nutrient
                label="Sat. fat"
                value={`${eaten.saturatedFat} / ≤ ${nutrients.saturatedFatMaxG} g`}
                warn={eaten.saturatedFat > nutrients.saturatedFatMaxG}
              />
              <Nutrient label="Salt" value={`${eaten.salt} / ≤ ${nutrients.saltMaxG} g`} warn={eaten.salt > nutrients.saltMaxG} />
            </dl>
            <p className="text-xs text-muted-foreground">
              {energy.tdeeSource === 'adaptive' ? 'Adaptive base' : `BMR ${formatKcal(energy.bmr)} × ${energy.pal}`} ={' '}
              {formatKcal(energy.base)}
              {energy.usualActivityKcal > 0 &&
                ` (TDEE ${formatKcal(energy.base + energy.usualActivityKcal)} − ${formatKcal(energy.usualActivityKcal)} usual activity)`}
              {energy.deficit > 0 && ` − ${formatKcal(energy.deficit)} deficit`}
              {energy.deficit < 0 && ` + ${formatKcal(-energy.deficit)} surplus`}
            </p>
            {energy.activityKcal > 0 && (
              <p className="text-xs text-muted-foreground">
                Activities: {Math.round(energy.activityShare * 100)} % of {formatKcal(energy.activityKcal)} kcal counted
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Figure(props: { label: string; value: string }) {
  return (
    <>
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className="font-semibold tabular-nums">{props.value}</dd>
    </>
  )
}

function MacroBar(props: { label: string; eaten: number; target: number }) {
  const percent = props.target ? Math.min(100, Math.round((props.eaten / props.target) * 100)) : 0
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-medium">{props.label}</span>
      <Progress value={percent} aria-label={props.label} className="h-1.5 bg-primary/15" />
      <span className="text-xs text-muted-foreground tabular-nums">
        {props.eaten} / {props.target} g
      </span>
    </div>
  )
}

function Nutrient(props: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className={cn('tabular-nums', props.warn && 'font-medium text-destructive')}>{props.value}</dd>
    </div>
  )
}
