import { useState } from 'react'
import { CircleAlert, CircleCheck, Upload } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { formatShortDay } from './dates.ts'
import { formatCount, formatWeight, getUnits } from './units.ts'
import { languageHeaders } from './offline/http.ts'
import { formatKcal, type ImportOptions, type ImportPlan, type ImportResult } from './history-types.ts'

/** Sends the zip as the request body (no multipart): ?dryRun=1 for the summary, else the import with options. */
async function upload<T>(file: File, query: string): Promise<T> {
  const response = await fetch(`/api/import/ont?${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip', ...languageHeaders() },
    body: file,
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error ?? `Upload failed (${response.status})`)
  return body
}

const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`
const dates = (list: string[]) => list.slice(0, 5).map(formatShortDay).join(', ') + (list.length > 5 ? ` and ${list.length - 5} more` : '')

/** More → Data: OpenNutriTracker export → dry run summary (counts, conflicts, choices) → import. */
export function OntImportCard() {
  const [file, setFile] = useState<File>()
  const [plan, setPlan] = useState<ImportPlan>()
  const [options, setOptions] = useState<ImportOptions>({ diary: 'skip', weights: 'skip', activities: 'skip', markComplete: false })
  const [result, setResult] = useState<ImportResult>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function choose(chosen: File | undefined) {
    setFile(chosen)
    setPlan(undefined)
    setResult(undefined)
    setError('')
    if (!chosen) return
    setBusy(true)
    try {
      setPlan(await upload<ImportPlan>(chosen, 'dryRun=1'))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function runImport() {
    setBusy(true)
    try {
      const query = new URLSearchParams({ ...options, markComplete: options.markComplete ? '1' : '0' })
      const done = await upload<ImportResult & { plan: ImportPlan }>(file!, query.toString())
      setResult(done)
      setPlan(done.plan)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const nothingNew = plan && plan.diary.new + plan.weights.new + plan.weights.conflictDates.length + plan.activities.new === 0
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Import from OpenNutriTracker</h2>
        <CardDescription>
          In ONT: Settings → Export / Import App Data → Export (JSON or CSV). Choose the zip here: you see what would be imported
          before anything is saved. Importing the same file again adds nothing.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Export file (.zip)</span>
          <input
            type="file"
            accept=".zip,application/zip"
            className="text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm"
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </label>
        {busy && <p className="text-sm text-muted-foreground">Reading…</p>}
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {plan && <Summary plan={plan} options={options} setOptions={setOptions} />}
        {result && (
          <p role="status" className="flex items-start gap-1.5 text-sm text-primary">
            <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            Imported {plural(result.entries, 'diary entry', 'diary entries')}, {plural(result.foods, 'food')},{' '}
            {plural(result.weights, 'weigh-in')} and {plural(result.activities, 'activity', 'activities')}
            {result.completeDays > 0 && `; ${plural(result.completeDays, 'day')} marked complete`}.
          </p>
        )}
        {plan && !result && (
          <Button className="self-start" disabled={busy || nothingNew} onClick={runImport}>
            <Upload /> Import
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

function Summary(props: { plan: ImportPlan; options: ImportOptions; setOptions: (options: ImportOptions) => void }) {
  const { plan, options, setOptions } = props
  const { diary, weights, activities, profile } = plan
  const set = (change: Partial<ImportOptions>) => setOptions({ ...options, ...change })
  return (
    <div className="flex flex-col gap-3 text-sm" aria-label="Import summary" role="region">
      <p>
        {plan.format.toUpperCase()} export
        {plan.from && plan.to && `, ${formatShortDay(plan.from)} – ${formatShortDay(plan.to)}`}
        {plan.dayStartMinutes > 0 && ` (ONT days start at ${String(Math.floor(plan.dayStartMinutes / 60)).padStart(2, '0')}:${String(plan.dayStartMinutes % 60).padStart(2, '0')})`}
      </p>
      <ul className="flex flex-col gap-2">
        <li>
          <span className="font-medium">Diary:</span> {plural(diary.new, 'new entry', 'new entries')} on {plural(diary.days, 'day')}
          {diary.alreadyImported > 0 && `, ${diary.alreadyImported} imported before`}. {plural(diary.newFoods, 'new food')} from your
          custom foods and recipes; {plural(diary.quickAdds, 'quick add')}; other products are kept as entries with their nutrients.
          <Conflict
            dates={diary.conflictDates}
            what="Your own entries"
            value={options.diary}
            onChange={(diaryChoice) => set({ diary: diaryChoice })}
            label="Days with entries"
            replace="Replace your entries"
          />
        </li>
        <li>
          <span className="font-medium">Weights:</span> {plural(weights.new, 'new weigh-in')}
          {weights.same > 0 && `, ${weights.same} you already have`}.
          <Conflict
            dates={weights.conflictDates}
            what="A different weight of yours"
            value={options.weights}
            onChange={(weightChoice) => set({ weights: weightChoice })}
            label="Different weights"
            replace="Use ONT's weight"
          />
        </li>
        <li>
          <span className="font-medium">Activities:</span> {plural(activities.new, 'new activity', 'new activities')} with ONT's
          minutes and kcal
          {activities.alreadyImported > 0 && `, ${activities.alreadyImported} imported before`}.
          {activities.approximate.length > 0 &&
            ` Closest activity type for: ${activities.approximate.map((a) => `${a.name} (${a.ontCode} → ${a.code})`).join(', ')}.`}
          <Conflict
            dates={activities.conflictDates}
            what="Your own activities"
            value={options.activities}
            onChange={(activityChoice) => set({ activities: activityChoice })}
            label="Days with activities"
            replace="Replace your activities"
          />
        </li>
      </ul>
      <label className="flex items-start gap-3">
        <Switch className="mt-0.5" checked={options.markComplete} onCheckedChange={(checked) => set({ markComplete: checked })} />
        <span>
          Mark imported days complete
          <span className="block text-xs text-muted-foreground">Only if you logged everything in ONT: the adaptive TDEE uses complete days.</span>
        </span>
      </label>
      {(profile.lastCalorieGoal || profile.lastWeight || profile.goalSettings) && (
        <div className="rounded-lg bg-muted p-3">
          <p className="font-medium">From your ONT profile (not applied)</p>
          <ul className="mt-1 text-muted-foreground">
            {profile.lastCalorieGoal && (
              <li>
                Daily goal on {formatShortDay(profile.lastCalorieGoal.date)}: {formatKcal(profile.lastCalorieGoal.kcal)} kcal
                {profile.lastCalorieGoal.proteinG !== null && `, protein ${Math.round(profile.lastCalorieGoal.proteinG)} g`}
              </li>
            )}
            {profile.goalSettings?.kcalAdjustment != null && <li>kcal adjustment: {profile.goalSettings.kcalAdjustment}</li>}
            {profile.goalSettings?.proteinGoalPct != null && (
              <li>
                Macros: {Math.round(profile.goalSettings.carbGoalPct! * 100)} % carbs, {Math.round(profile.goalSettings.proteinGoalPct * 100)} %
                protein, {Math.round(profile.goalSettings.fatGoalPct! * 100)} % fat
              </li>
            )}
            {profile.lastWeight && (
              <li>
                Last weight: {formatWeight(profile.lastWeight.kg, getUnits(), { digits: 2 })} on {formatShortDay(profile.lastWeight.date)}
              </li>
            )}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">ONT exports no height, birthday or activity level; set your profile by hand.</p>
        </div>
      )}
    </div>
  )
}

function Conflict(props: {
  dates: string[]
  what: string
  value: 'skip' | 'replace'
  onChange: (value: 'skip' | 'replace') => void
  label: string
  replace: string
}) {
  if (props.dates.length === 0) return null
  return (
    <div className="mt-1 flex flex-col gap-1 rounded-md border border-dashed p-2">
      <span>
        {props.what} on {plural(props.dates.length, 'date')}: {dates(props.dates)}
      </span>
      <NativeSelect aria-label={props.label} value={props.value} onChange={(e) => props.onChange(e.target.value as 'skip' | 'replace')}>
        <NativeSelectOption value="skip">Skip these dates (keep yours)</NativeSelectOption>
        <NativeSelectOption value="replace">{props.replace}</NativeSelectOption>
      </NativeSelect>
    </div>
  )
}
