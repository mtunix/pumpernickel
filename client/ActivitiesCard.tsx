import { useEffect, useState } from 'react'
import { Dumbbell, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api } from './api.ts'
import { useBusy } from './use-busy.ts'
import type { CompendiumActivity, DayActivity } from './nutrition-types.ts'
import { optimisticActivity } from './offline/optimistic.ts'

const kcalText = (kcal: number | null) => (kcal === null ? '– kcal' : `${kcal} kcal`)

/** The date's activities: "From training" (minutes from done sets, can be corrected) and the ones added by hand. */
export function ActivitiesCard(props: { date: string; activities: DayActivity[]; save: (request: Promise<unknown>) => Promise<boolean> }) {
  const [adding, setAdding] = useState(false)
  const training = props.activities.filter((a) => a.source === 'training')
  const manual = props.activities.filter((a) => a.source === 'manual')

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Activities</h2>
        <CardDescription>MET values from the 2024 Adult Compendium of Physical Activities.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {props.activities.length === 0 && <p className="text-muted-foreground">No activities.</p>}
        {training.length > 0 && (
          <section aria-label="From training" className="flex flex-col gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase">
              <Dumbbell className="size-3.5" aria-hidden /> From training
            </h3>
            <ul className="flex flex-col gap-2">
              {training.map((activity) => (
                <TrainingRow key={`${props.date}-${activity.code}-${activity.minutes}`} date={props.date} activity={activity} save={props.save} />
              ))}
            </ul>
          </section>
        )}
        {manual.length > 0 && (
          <ul aria-label="Added activities" className="flex flex-col gap-2">
            {manual.map((activity) => (
              <li key={activity.id} className="flex items-center gap-2 rounded-lg border p-2.5">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="line-clamp-2 text-sm font-medium">{activity.description}</span>
                  <span className="text-xs text-muted-foreground">
                    {activity.minutes} min · {kcalText(activity.kcal)}
                    {activity.note && ` · ${activity.note}`}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground"
                  aria-label={`Delete ${activity.description}`}
                  onClick={() => props.save(api.delete(`/api/activities/${activity.id}`))}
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
              if (await props.save(api.post(`/api/days/${props.date}/activities`, body, { optimistic }))) setAdding(false)
            }}
          />
        ) : (
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus /> Add activity
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}

function TrainingRow(props: { date: string; activity: DayActivity; save: (request: Promise<unknown>) => Promise<boolean> }) {
  const { activity } = props
  const [minutes, setMinutes] = useState(String(activity.minutes))
  const url = `/api/days/${props.date}/training-minutes/${activity.code}`

  function saveMinutes() {
    const value = Number(minutes.replace(',', '.'))
    if (minutes.trim() === '' || !Number.isFinite(value) || value === activity.minutes) return setMinutes(String(activity.minutes))
    props.save(api.put(url, { minutes: value }))
  }

  return (
    <li className="flex items-center gap-2 rounded-lg border p-2.5">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="line-clamp-2 text-sm font-medium">{activity.description}</span>
        <span className="text-xs text-muted-foreground">
          {activity.note}
          {activity.overridden && ` · from sets: ${activity.setMinutes} min`}
        </span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <label className="flex items-center gap-1 text-sm">
          <Input
            aria-label={`Minutes of ${activity.description}`}
            inputMode="decimal"
            className="h-7 w-14 text-right"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            onBlur={saveMinutes}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          min
        </label>
        <span className="text-xs text-muted-foreground tabular-nums">{kcalText(activity.kcal)}</span>
      </div>
      {activity.overridden && (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground"
          aria-label={`Reset minutes of ${activity.description}`}
          onClick={() => props.save(api.delete(url))}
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
    if (chosen) void run(() => props.onAdd({ code: chosen.code, minutes: Number(minutes.replace(',', '.')), note }, chosen))
  }

  if (chosen)
    return (
      <form className="flex w-full flex-col gap-2" onSubmit={submit}>
        <p className="text-sm">
          <span className="font-medium">{chosen.description}</span>
          <span className="text-muted-foreground"> · {chosen.met} MET</span>
        </p>
        <div className="flex gap-2">
          <Input
            aria-label="Minutes"
            placeholder="Minutes"
            inputMode="decimal"
            className="w-24 bg-background"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            pattern="\d+([.,]\d+)?"
            required
            autoFocus
          />
          <Input aria-label="Note" placeholder="Note (optional)" className="flex-1 bg-background" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            Add
          </Button>
          <Button type="button" variant="ghost" onClick={() => setChosen(undefined)}>
            Back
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
            aria-label="Search activities"
            placeholder="Search activities (English)"
            className="bg-background pl-8"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>
        <Button variant="ghost" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
      <ul aria-label="Activities found" className="flex max-h-80 flex-col overflow-y-auto rounded-lg border bg-background">
        {results.map((activity) => (
          <li key={activity.code} className="border-b last:border-b-0">
            <button
              type="button"
              className="flex w-full items-baseline gap-2 px-3 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted"
              onClick={() => setChosen(activity)}
            >
              <span className="flex-1">{activity.description}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{activity.met} MET</span>
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">Nothing found.</li>}
      </ul>
    </div>
  )
}
