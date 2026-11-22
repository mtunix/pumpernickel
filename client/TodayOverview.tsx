import { useCallback, useState } from 'react'
import { ChevronLeft, ChevronRight, CircleAlert, Dumbbell, UserRound } from 'lucide-react'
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
import { WaistEntry, type Waist } from './WaistEntry.tsx'
import { WeightCard } from './WeightCard.tsx'

export const formatKcal = (kcal: number) => Math.round(kcal).toLocaleString('en-GB')

/** The Today screen: kcal left, macros, week, weight, meals, activities, supplements and a link to the training. */
export function TodayOverview(props: { today: string; onOpenProfile: () => void; onOpenSupplements?: () => void; onOpenTraining: () => void }) {
  const [date, setDate] = useState(props.today)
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

      {shown?.ready && <Budget energy={shown} />}
      {shown?.ready && <Macros energy={shown} />}

      {shown && (
        <WeightCard
          date={date}
          weight={shown.weight}
          goal={shown.ready ? shown.goalWeight : null}
          done={weighedIn && waistRecent}
          summary={waistOfDate?.last ? `waist ${Math.round(waistOfDate.last.cm * 10) / 10} cm${waistOfDate.last.date !== date ? `, ${formatShortDay(waistOfDate.last.date)}` : ''}` : undefined}
          onSave={(kg) => save(api.put(`/api/weights/${date}`, { kg }))}
          onDelete={() => save(api.delete(`/api/weights/${date}`))}
        >
          <WaistEntry date={date} save={save} onLoaded={onWaist} />
        </WeightCard>
      )}

      <DiaryMeals date={date} onChange={reload} />

      {shown && <ActivitiesCard date={date} activities={shown.activities} save={save} />}

      <SupplementsCard date={date} save={save} onManage={() => props.onOpenSupplements?.()} />

      <Button variant="outline" className="self-start" onClick={props.onOpenTraining}>
        <Dumbbell /> {date === props.today ? "Today's training" : 'Training'}
      </Button>
    </div>
  )
}

function Budget({ energy }: { energy: Extract<Energy, { ready: true }> }) {
  const over = energy.left < 0
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="text-center">
          <p className={cn('text-5xl font-semibold tracking-tight tabular-nums', over && 'text-destructive')}>
            {formatKcal(Math.abs(energy.left))}
          </p>
          <p className="text-sm text-muted-foreground">{over ? 'kcal over today' : 'kcal left today'}</p>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-center">
          <Figure label="Target" value={formatKcal(energy.target)} />
          <Figure label="Eaten" value={formatKcal(energy.eaten.kcal)} />
          <Figure
            label="Activities"
            value={`+${formatKcal(energy.creditedActivityKcal)}`}
            hint={energy.activityKcal ? `${Math.round(energy.activityShare * 100)} % of ${formatKcal(energy.activityKcal)}` : undefined}
          />
        </dl>
        <p className="text-center text-xs text-muted-foreground">
          {energy.tdeeSource === 'adaptive' ? 'Adaptive base' : `BMR ${formatKcal(energy.bmr)} × ${energy.pal}`} ={' '}
          {formatKcal(energy.base)}
          {energy.usualActivityKcal > 0 &&
            ` (TDEE ${formatKcal(energy.base + energy.usualActivityKcal)} − ${formatKcal(energy.usualActivityKcal)} usual activity)`}
          {energy.deficit > 0 && ` − ${formatKcal(energy.deficit)} deficit`}
          {energy.deficit < 0 && ` + ${formatKcal(-energy.deficit)} surplus`}
        </p>
        <p className="border-t pt-3 text-center text-sm" aria-label="This week">
          <span className="font-medium tabular-nums">
            {formatKcal(Math.abs(energy.week.left))} kcal {energy.week.left < 0 ? 'over' : 'left'} this week
          </span>
          <span className="text-muted-foreground">
            {' '}
            · {formatKcal(energy.week.eaten)} of {formatKcal(energy.week.target)}
          </span>
        </p>
      </CardContent>
    </Card>
  )
}

function Figure(props: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{props.label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{props.value}</dd>
      {props.hint && <dd className="text-[11px] text-muted-foreground">{props.hint}</dd>}
    </div>
  )
}

function Macros({ energy }: { energy: Extract<Energy, { ready: true }> }) {
  const { eaten, macros, nutrients } = energy
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Macros</h2>
        <CardDescription>
          {macros.ratio.protein} % protein · {macros.ratio.carbs} % carbs · {macros.ratio.fat} % fat
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <MacroBar label="Protein" eaten={eaten.protein} target={macros.proteinG} />
        <MacroBar label="Carbs" eaten={eaten.carbs} target={macros.carbsG} />
        <MacroBar label="Fat" eaten={eaten.fat} target={macros.fatG} />
        <dl aria-label="Nutrients" className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 border-t pt-3 text-sm">
          <Nutrient label="Fibre" value={`${eaten.fibre} / ≥ ${nutrients.fibreMinG} g`} />
          <Nutrient label="Sugar" value={`${eaten.sugar} / ≤ ${nutrients.sugarMaxG} g`} warn={eaten.sugar > nutrients.sugarMaxG} />
          <Nutrient
            label="Sat. fat"
            value={`${eaten.saturatedFat} / ≤ ${nutrients.saturatedFatMaxG} g`}
            warn={eaten.saturatedFat > nutrients.saturatedFatMaxG}
          />
          <Nutrient label="Salt" value={`${eaten.salt} / ≤ ${nutrients.saltMaxG} g`} warn={eaten.salt > nutrients.saltMaxG} />
        </dl>
      </CardContent>
    </Card>
  )
}

function MacroBar(props: { label: string; eaten: number; target: number }) {
  const percent = props.target ? Math.min(100, Math.round((props.eaten / props.target) * 100)) : 0
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-sm">
        <span className="font-medium">{props.label}</span>
        <span className="text-muted-foreground tabular-nums">
          {props.eaten} / {props.target} g
        </span>
      </div>
      <Progress value={percent} aria-label={props.label} className="h-2 bg-primary/15" />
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
