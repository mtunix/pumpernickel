import { useEffect, useState } from 'react'
import { CalendarClock, Dumbbell, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api } from '../common/api.ts'
import { getT, useT } from '../i18n/index.ts'
import { useBusy } from '../common/use-busy.ts'
import type { CompendiumActivity, DayActivity, PlannedActivity } from '../energy/nutrition-types.ts'
import { optimisticActivity } from '../offline/optimistic.ts'
import { writes } from '../offline/writes.ts'
import { formatNumber, inputNumber, parseNumber } from '../common/units.ts'

const kcalText = (kcal: number | null) => `${kcal === null ? getT().common.unknown : formatNumber(kcal, { digits: 0 })} kcal`

/**
 * The date's activities: "From training" (minutes from done sets, can be corrected), the ones added by hand, and
 * today's "Planned" (the plan's sessions not logged yet, an estimate counted in the target until they are).
 */
export function ActivitiesCard(props: {
  date: string
  activities: DayActivity[]
  planned?: PlannedActivity[]
  save: (request: Promise<unknown>) => Promise<boolean>
}) {
  const t = useT().today.activities
  const [adding, setAdding] = useState(false)
  const training = props.activities.filter((a) => a.source === 'training')
  const manual = props.activities.filter((a) => a.source === 'manual')
  const planned = props.planned ?? []

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.source}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {props.activities.length === 0 && planned.length === 0 && <p className="text-muted-foreground">{t.none}</p>}
        {training.length > 0 && (
          <section aria-label={t.fromTraining} className="flex flex-col gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase">
              <Dumbbell className="size-3.5" aria-hidden /> {t.fromTraining}
            </h3>
            <ul className="flex flex-col gap-2">
              {training.map((activity) => (
                <TrainingRow key={`${props.date}-${activity.code}-${activity.minutes}`} date={props.date} activity={activity} save={props.save} />
              ))}
            </ul>
          </section>
        )}
        {planned.length > 0 && (
          <section aria-label={t.planned} className="flex flex-col gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase">
              <CalendarClock className="size-3.5" aria-hidden /> {t.planned}
            </h3>
            <p className="-mt-1 text-xs text-muted-foreground">{t.plannedHint}</p>
            <ul className="flex flex-col gap-2">
              {planned.map((activity) => (
                <li key={activity.code} className="flex items-center gap-2 rounded-lg border border-dashed p-2.5">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="line-clamp-2 text-sm font-medium">{activity.description}</span>
                    <span className="text-xs text-muted-foreground">{activity.note}</span>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5 text-sm">
                    <span className="tabular-nums">
                      {formatNumber(activity.minutes, { digits: 0 })} {t.min}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">~{kcalText(activity.kcal)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {manual.length > 0 && (
          <ul aria-label={t.added} className="flex flex-col gap-2">
            {manual.map((activity) => (
              <li key={activity.id} className="flex items-center gap-2 rounded-lg border p-2.5">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="line-clamp-2 text-sm font-medium">{activity.description}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatNumber(activity.minutes)} {t.min} · {kcalText(activity.kcal)}
                    {activity.note && ` · ${activity.note}`}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground"
                  aria-label={t.delete(activity.description)}
                  onClick={() => props.save(api.send(writes.deleteActivity({ id: activity.id! })))}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <CardFooter className="border-t bg-muted/50 py-3">
        {adding ? (
          <AddActivityForm
            onCancel={() => setAdding(false)}
            onAdd={async (body, activity) => {
              const optimistic = optimisticActivity(activity, body.minutes, body.note) // shown while offline
              if (await props.save(api.send(writes.addActivity({ date: props.date }, body, optimistic)))) setAdding(false)
            }}
          />
        ) : (
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus /> {t.add}
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}

function TrainingRow(props: { date: string; activity: DayActivity; save: (request: Promise<unknown>) => Promise<boolean> }) {
  const { activity } = props
  const t = useT().today.activities
  const [minutes, setMinutes] = useState(inputNumber(activity.minutes))
  const at = { date: props.date, code: activity.code }

  function saveMinutes() {
    const value = parseNumber(minutes)
    const shown = inputNumber(activity.minutes) // rounded to 2 decimals: unchanged text is no change
    if (minutes.trim() === '' || !Number.isFinite(value) || value === activity.minutes || minutes.trim() === shown) return setMinutes(shown)
    props.save(api.send(writes.trainingMinutes(at, value)))
  }

  return (
    <li className="flex items-center gap-2 rounded-lg border p-2.5">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="line-clamp-2 text-sm font-medium">{activity.description}</span>
        <span className="text-xs text-muted-foreground">
          {activity.note}
          {activity.overridden && t.fromSets(activity.setMinutes === null ? getT().common.unknown : formatNumber(activity.setMinutes))}
        </span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <label className="flex items-center gap-1 text-sm">
          <Input
            aria-label={t.minutesOf(activity.description)}
            inputMode="decimal"
            className="h-7 w-14 text-right"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            onBlur={saveMinutes}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          {t.min}
        </label>
        <span className="text-xs text-muted-foreground tabular-nums">{kcalText(activity.kcal)}</span>
      </div>
      {activity.overridden && (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground"
          aria-label={t.resetMinutes(activity.description)}
          onClick={() => props.save(api.send(writes.trainingMinutes(at, null)))}
        >
          <RotateCcw />
        </Button>
      )}
    </li>
  )
}

function AddActivityForm(props: {
  onCancel: () => void
  onAdd: (body: { code: string; minutes: number; note: string }, activity: CompendiumActivity) => unknown
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CompendiumActivity[]>([])
  const [chosen, setChosen] = useState<CompendiumActivity>()
  const [minutes, setMinutes] = useState('')
  const [note, setNote] = useState('')
  const [busy, run] = useBusy()
  const t = useT()

  useEffect(() => {
    let current = true // a slower answer to an older query must not replace a newer one
    api
      .get<CompendiumActivity[]>(`/api/activities/search?q=${encodeURIComponent(query)}`)
      .then((found) => current && setResults(found))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [query])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (chosen) void run(() => props.onAdd({ code: chosen.code, minutes: parseNumber(minutes), note }, chosen))
  }

  if (chosen)
    return (
      <form className="flex w-full flex-col gap-2" onSubmit={submit}>
        <p className="text-sm">
          <span className="font-medium">{chosen.description}</span>
          <span className="text-muted-foreground"> · {formatNumber(chosen.met)} MET</span>
        </p>
        <div className="flex gap-2">
          <Input
            aria-label={t.today.activities.minutes}
            placeholder={t.today.activities.minutes}
            inputMode="decimal"
            className="w-24 bg-background"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            pattern="\d+([.,]\d+)?"
            required
            autoFocus
          />
          <Input
            aria-label={t.common.note}
            placeholder={`${t.common.note} (${t.common.optional})`}
            className="flex-1 bg-background"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {t.common.add}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setChosen(undefined)}>
            {t.common.back}
          </Button>
        </div>
      </form>
    )

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            aria-label={t.today.activities.search}
            placeholder={t.today.activities.searchPlaceholder}
            className="bg-background pl-8"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>
        <Button variant="ghost" onClick={props.onCancel}>
          {t.common.cancel}
        </Button>
      </div>
      <ul aria-label={t.today.activities.found} className="flex max-h-80 flex-col overflow-y-auto rounded-lg border bg-background">
        {results.map((activity) => (
          <li key={activity.code} className="border-b last:border-b-0">
            <button
              type="button"
              className="flex w-full items-baseline gap-2 px-3 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted"
              onClick={() => setChosen(activity)}
            >
              <span className="flex-1">{activity.description}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatNumber(activity.met)} MET</span>
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">{t.today.activities.nothingFound}</li>}
      </ul>
    </div>
  )
}
