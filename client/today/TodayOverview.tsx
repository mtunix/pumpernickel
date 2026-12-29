import { useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Dumbbell, UserRound } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { ActivitiesCard } from '../activities/ActivitiesCard.tsx'
import { api } from '../common/api.ts'
import { writes } from '../offline/writes.ts'
import { BackupReminder } from '../data/BackupReminder.tsx'
import { MondayCheckIn } from '../energy/CheckInCard.tsx'
import { NotLoaded } from '../common/NotLoaded.tsx'
import { addDays, formatDay, formatShortDayOrDate } from '../common/dates.ts'
import { usePageData } from '../common/page-data.ts'
import { standalone } from '../common/standalone.ts'
import { Together, useWaits } from '../common/Together.tsx'
import { DiaryMeals } from '../diary/DiaryMeals.tsx'
import { useT } from '../i18n/index.ts'
import { SupplementsCard } from '../supplements/SupplementsCard.tsx'
import type { Energy } from '../energy/nutrition-types.ts'
import { formatKcal, formatLength, formatNumber, getUnits } from '../common/units.ts'
import { useWaistEvery } from '../body/waist-setting.ts'
import { isWaistDue, useWaist, WaistEntry } from '../body/WaistEntry.tsx'
import { WeightCard } from '../body/WeightCard.tsx'

/** "2,450", "2.450" (common/units.ts). */
export { formatKcal }

/**
 * The Today screen: kcal left with macros and week, supplements, weight, meals, activities and a link to the training.
 * The day shown is `date` with `onDateChange` (the app keeps it in the URL), else its own, starting at today. addFood: opened
 * with the add sheet open, which onAddOpened hears of.
 */
export function TodayOverview(props: {
  today: string
  date?: string
  onDateChange?: (date: string) => void
  addFood?: boolean
  onAddOpened?: () => void
  onOpenProfile: () => void
  onOpenSupplements?: () => void
  onOpenTraining: () => void
}) {
  const t = useT()
  const [ownDate, setOwnDate] = useState(props.today)
  const date = props.date ?? ownDate
  const setDate = props.onDateChange ?? setOwnDate
  // save: a refused change says why at the top; after any change the numbers load again.
  const { data: shown, failed, error, save, reload } = usePageData<Energy>(`/api/energy/${date}`)
  // The weight card folds once weighed in and, if they measure it, the waist isn't due (not known, it didn't load: folded).
  const waistEvery = useWaistEvery()
  const waist = useWaist(date, waistEvery !== null)
  const waistOfDate = waist.data
  const weighedIn = shown?.weight?.weighIn != null

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Alert variant="destructive" className="sticky top-16 z-10">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon-lg" aria-label={t.common.previousDay} onClick={() => setDate(addDays(date, -1))}>
          <ChevronLeft />
        </Button>
        <div className="flex flex-1 flex-col items-center">
          <h2 className="text-lg font-semibold">{formatDay(date)}</h2>
          {date === props.today ? (
            <p className="text-sm text-muted-foreground">{t.common.today}</p>
          ) : (
            <Button variant="link" size="sm" className="h-5 px-0" onClick={() => setDate(props.today)}>
              {t.common.today}
            </Button>
          )}
        </div>
        <Button variant="ghost" size="icon-lg" aria-label={t.common.nextDay} onClick={() => setDate(addDays(date, 1))}>
          <ChevronRight />
        </Button>
      </div>

      {failed && <NotLoaded what={t.today.thisDay} onRetry={reload} />}

      {shown && !shown.ready && shown.missing.includes('profile') && (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold">{t.today.profile.title}</h2>
            <CardDescription>{t.today.profile.text}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={props.onOpenProfile}>
              <UserRound /> {t.today.profile.button}
            </Button>
          </CardContent>
        </Card>
      )}
      {shown && !shown.ready && !shown.missing.includes('profile') && (
        <Card>
          <CardContent className="text-muted-foreground">{t.today.enterWeight}</CardContent>
        </Card>
      )}

      <Together of={date} className="flex flex-col gap-4">
        <Waits on={(!shown && !failed) || waist.loading} />
        {standalone && date === props.today && <BackupReminder today={props.today} />}
        {date === props.today && <MondayCheckIn today={props.today} onChange={reload} />}

        {shown?.ready && <Numbers energy={shown} today={props.today} />}

        <SupplementsCard key={date} date={date} save={save} onManage={() => props.onOpenSupplements?.()} />

        {shown && (
          <WeightCard
            date={date}
            weight={shown.weight}
            goal={shown.ready ? shown.goalWeight : null}
            done={weighedIn && !(waistOfDate && isWaistDue(waistOfDate, date, waistEvery))}
            summary={
              waistOfDate?.last
                ? t.today.waistSummary(
                    formatLength(waistOfDate.last.cm, getUnits()),
                    waistOfDate.last.date !== date ? formatShortDayOrDate(waistOfDate.last.date, date) : undefined,
                  )
                : undefined
            }
            onSave={(kg) => save(api.send(writes.weighIn({ date }, kg)))}
            onDelete={() => save(api.send(writes.weighIn({ date }, null)))}
          >
            {waistEvery !== null && <WaistEntry date={date} save={save} waist={waist} />}
          </WeightCard>
        )}

        <DiaryMeals date={date} onChange={reload} addNow={props.addFood} onAddOpened={props.onAddOpened} />

        {shown && <ActivitiesCard date={date} activities={shown.activities} planned={shown.planned ?? []} save={save} />}

        <Button variant="outline" className="self-start" onClick={props.onOpenTraining}>
          <Dumbbell /> {date === props.today ? t.today.todaysTraining : t.today.training}
        </Button>
      </Together>
    </div>
  )
}

/** What this page loads itself, for the Together below it. */
function Waits({ on }: { on: boolean }) {
  useWaits(on)
  return null
}

/** kcal left with the target, eaten and activities, the macros and the week; the base and nutrient limits fold away. */
function Numbers({ energy, today }: { energy: Extract<Energy, { ready: true }>; today: string }) {
  const t = useT()
  const n = t.today.numbers
  const [open, setOpen] = useState(false)
  const { eaten, macros, nutrients } = energy
  const over = energy.left < 0
  const thisWeek = energy.week.start <= today && today <= energy.week.end
  const exceeded = [
    eaten.sugar > nutrients.sugarMaxG && n.exceeded.sugar,
    eaten.saturatedFat > nutrients.saturatedFatMaxG && n.exceeded.saturatedFat,
    eaten.salt > nutrients.saltMaxG && n.exceeded.salt,
  ].filter((name) => name !== false)
  const grams = (value: number) => formatNumber(value) // whole grams, salt to 0.1 g (shared/energy.ts)
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <p className={cn('text-4xl font-semibold tracking-tight tabular-nums', over && 'text-destructive')}>{formatKcal(Math.abs(energy.left))}</p>
            <p className="text-sm text-muted-foreground">{(over ? n.over : n.left)(energy.date === today)}</p>
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-right text-sm">
            <Figure label={n.target} value={formatKcal(energy.target)} />
            <Figure label={n.eaten} value={formatKcal(energy.eaten.kcal)} />
            <Figure label={n.activities} value={`+${formatKcal(energy.creditedActivityKcal)}`} />
            {(energy.creditedPlannedKcal ?? 0) > 0 && <Figure label={n.planned} value={`+${formatKcal(energy.creditedPlannedKcal!)}`} />}
          </dl>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <MacroBar label={t.common.nutrients.protein} eaten={eaten.protein} target={macros.proteinG} />
          <MacroBar label={t.common.nutrients.carbs} eaten={eaten.carbs} target={macros.carbsG} />
          <MacroBar label={t.common.nutrients.fat} eaten={eaten.fat} target={macros.fatG} />
        </div>
        <div className="flex items-center gap-2 border-t pt-2">
          <p className="flex-1 text-sm" aria-label={n.week(thisWeek)}>
            <span className="font-medium tabular-nums">
              {(energy.week.left < 0 ? n.weekOver : n.weekLeft)(formatKcal(Math.abs(energy.week.left)), thisWeek)}
            </span>
            <span className="text-muted-foreground"> · {n.weekOf(formatKcal(energy.week.eaten), formatKcal(energy.week.target))}</span>
            {!open && exceeded.length > 0 && <span className="block font-medium text-destructive">{n.overLimit(exceeded.join(', '))}</span>}
          </p>
          <Button variant="ghost" size="icon-sm" aria-label={open ? n.hideDetails : n.showDetails} aria-expanded={open} onClick={() => setOpen(!open)}>
            <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
          </Button>
        </div>
        {open && (
          <div className="-mt-2 flex flex-col gap-2 text-sm">
            <p className="text-muted-foreground">
              {n.ratio(formatNumber(macros.ratio.protein), formatNumber(macros.ratio.carbs), formatNumber(macros.ratio.fat))}
            </p>
            <dl aria-label={n.nutrients} className="grid grid-cols-2 gap-x-4 gap-y-1">
              <Nutrient label={t.common.nutrients.fibre} value={`${grams(eaten.fibre)} / ≥ ${grams(nutrients.fibreMinG)} g`} />
              <Nutrient
                label={t.common.nutrients.sugar}
                value={`${grams(eaten.sugar)} / ≤ ${grams(nutrients.sugarMaxG)} g`}
                warn={eaten.sugar > nutrients.sugarMaxG}
              />
              <Nutrient
                label={t.common.nutrientsShort.saturatedFat}
                value={`${grams(eaten.saturatedFat)} / ≤ ${grams(nutrients.saturatedFatMaxG)} g`}
                warn={eaten.saturatedFat > nutrients.saturatedFatMaxG}
              />
              <Nutrient
                label={t.common.nutrients.salt}
                value={`${grams(eaten.salt)} / ≤ ${grams(nutrients.saltMaxG)} g`}
                warn={eaten.salt > nutrients.saltMaxG}
              />
            </dl>
            <p className="text-xs text-muted-foreground">
              {energy.tdeeSource === 'adaptive' ? n.adaptiveBase : n.bmr(formatKcal(energy.bmr), formatNumber(energy.pal, { digits: 3 }))} ={' '}
              {formatKcal(energy.base)}
              {energy.usualActivityKcal > 0 && n.usualActivity(formatKcal(energy.base + energy.usualActivityKcal), formatKcal(energy.usualActivityKcal))}
              {energy.deficit > 0 && n.deficit(formatKcal(energy.deficit))}
              {energy.deficit < 0 && n.surplus(formatKcal(-energy.deficit))}
            </p>
            {energy.activityKcal > 0 && (
              <p className="text-xs text-muted-foreground">
                {n.activityShare(formatNumber(energy.activityShare * 100, { digits: 0 }), formatKcal(energy.activityKcal))}
              </p>
            )}
            {(energy.plannedKcal ?? 0) > 0 && (
              <p className="text-xs text-muted-foreground">
                {n.plannedShare(formatNumber(energy.activityShare * 100, { digits: 0 }), formatKcal(energy.plannedKcal!))}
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
        {formatNumber(props.eaten)} / {formatNumber(props.target)} g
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
