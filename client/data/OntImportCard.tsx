import { useRef, useState } from 'react'
import { CircleAlert, CircleCheck, Upload } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { localDate } from '../../shared/dates.ts'
import { formatShortDayOrDate, formatTime } from '../common/dates.ts'
import { getT, useT } from '../i18n/index.ts'
import { formatCount, formatNumber, formatWeight, getUnits } from '../common/units.ts'
import { callApi, languageHeaders, personHeaders } from '../offline/http.ts'
import { formatKcal, type ImportOptions, type ImportPlan, type ImportResult } from '../energy/history-types.ts'

/** Sends the zip as the request body (no multipart): ?dryRun=1 for the summary, else the import with options. */
async function upload<T>(file: File, query: string): Promise<T> {
  const response = await callApi(`/api/import/ont?${query}`, {
    method: 'POST',
    // (Not JSON: X-Pumpernickel says it is the app's own request, not another site's; server/auth/csrf.ts.)
    headers: { 'Content-Type': 'application/zip', 'X-Pumpernickel': '1', ...languageHeaders(), ...personHeaders() },
    body: file,
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error ?? getT().data.ont.uploadFailed(response.status))
  return body
}

/** A count with its noun, from the texts: plural(3, t.days) → "3 days". */
const plural = (n: number, noun: (n: number, count: string) => string) => noun(n, formatCount(n))
/** A day as the summary names it: with its year when it isn't this one, as an export is often years old. */
const shortDay = (date: string) => formatShortDayOrDate(date, localDate())
const dates = (list: string[]) => list.slice(0, 5).map(shortDay).join(', ') + (list.length > 5 ? getT().data.ont.moreDates(list.length - 5) : '')

/** More → Data: OpenNutriTracker export → dry run summary (counts, conflicts, choices) → import. */
export function OntImportCard() {
  const [file, setFile] = useState<File>()
  const latest = useRef<File>(undefined) // the file chosen last: a slower answer for the one before is dropped
  const [plan, setPlan] = useState<ImportPlan>()
  const [options, setOptions] = useState<ImportOptions>({ diary: 'skip', weights: 'skip', activities: 'skip', markComplete: false })
  const [result, setResult] = useState<ImportResult>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const t = useT().data.ont

  async function choose(chosen: File | undefined) {
    setFile(chosen)
    latest.current = chosen
    setPlan(undefined)
    setResult(undefined)
    setError('')
    setBusy(chosen !== undefined)
    if (!chosen) return
    try {
      const summary = await upload<ImportPlan>(chosen, 'dryRun=1')
      if (latest.current === chosen) setPlan(summary)
    } catch (e) {
      if (latest.current === chosen) setError((e as Error).message)
    } finally {
      if (latest.current === chosen) setBusy(false)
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
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{t.file}</span>
          <input
            type="file"
            accept=".zip,application/zip"
            className="text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm"
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </label>
        {busy && <p className="text-sm text-muted-foreground">{t.reading}</p>}
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {plan && <Summary plan={plan} options={options} setOptions={setOptions} />}
        {result && (
          <p role="status" className="flex items-start gap-1.5 text-sm text-success">
            <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t.imported(
              plural(result.entries, t.diaryEntries),
              plural(result.foods, t.foods),
              plural(result.weights, t.weighIns),
              plural(result.activities, t.activities),
              result.completeDays > 0 ? plural(result.completeDays, t.markedDays) : undefined,
            )}
          </p>
        )}
        {plan && !result && (
          <Button className="self-start" disabled={busy || nothingNew} onClick={runImport}>
            <Upload /> {t.import}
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
  const t = useT().data.ont
  const dayStart = `${String(Math.floor(plan.dayStartMinutes / 60)).padStart(2, '0')}:${String(plan.dayStartMinutes % 60).padStart(2, '0')}`
  return (
    <div className="flex flex-col gap-3 text-sm" aria-label={t.summary} role="region">
      <p>
        {t.format(plan.format.toUpperCase())}
        {plan.from && plan.to && `, ${shortDay(plan.from)} – ${shortDay(plan.to)}`}
        {plan.dayStartMinutes > 0 && t.dayStart(formatTime(dayStart))}
      </p>
      <ul className="flex flex-col gap-2">
        <li>
          <span className="font-medium">{t.diaryLabel}</span>{' '}
          {t.diary(
            plural(diary.new, t.newEntries),
            plural(diary.days, t.days),
            diary.alreadyImported,
            plural(diary.newFoods, t.newFoods),
            plural(diary.quickAdds, t.quickAdds),
          )}
          <Conflict dates={diary.conflictDates} {...t.diaryConflict} value={options.diary} onChange={(diaryChoice) => set({ diary: diaryChoice })} />
        </li>
        <li>
          <span className="font-medium">{t.weightsLabel}</span> {t.weights(plural(weights.new, t.newWeighIns), weights.same)}
          <Conflict dates={weights.conflictDates} {...t.weightConflict} value={options.weights} onChange={(weightChoice) => set({ weights: weightChoice })} />
        </li>
        <li>
          <span className="font-medium">{t.activitiesLabel}</span> {t.activitiesText(plural(activities.new, t.newActivities), activities.alreadyImported)}
          {activities.approximate.length > 0 && t.approximate(activities.approximate.map((a) => `${a.name} (${a.ontCode} → ${a.code})`).join(', '))}
          <Conflict
            dates={activities.conflictDates}
            {...t.activityConflict}
            value={options.activities}
            onChange={(activityChoice) => set({ activities: activityChoice })}
          />
        </li>
      </ul>
      <label className="flex items-start gap-3">
        <Switch className="mt-0.5" checked={options.markComplete} onCheckedChange={(checked) => set({ markComplete: checked })} />
        <span>
          {t.markComplete}
          <span className="block text-xs text-muted-foreground">{t.markCompleteHint}</span>
        </span>
      </label>
      {(profile.lastCalorieGoal || profile.lastWeight || profile.goalSettings) && (
        <div className="rounded-lg bg-muted p-3">
          <p className="font-medium">{t.profile}</p>
          <ul className="mt-1 text-muted-foreground">
            {profile.lastCalorieGoal && (
              <li>
                {t.dailyGoal(
                  shortDay(profile.lastCalorieGoal.date),
                  formatKcal(profile.lastCalorieGoal.kcal),
                  profile.lastCalorieGoal.proteinG !== null ? formatNumber(profile.lastCalorieGoal.proteinG, { digits: 0 }) : undefined,
                )}
              </li>
            )}
            {profile.goalSettings?.kcalAdjustment != null && <li>{t.kcalAdjustment(formatNumber(profile.goalSettings.kcalAdjustment, { digits: 2 }))}</li>}
            {profile.goalSettings?.proteinGoalPct != null && (
              <li>
                {t.macros(
                  formatNumber(profile.goalSettings.carbGoalPct! * 100, { digits: 0 }),
                  formatNumber(profile.goalSettings.proteinGoalPct * 100, { digits: 0 }),
                  formatNumber(profile.goalSettings.fatGoalPct! * 100, { digits: 0 }),
                )}
              </li>
            )}
            {profile.lastWeight && (
              <li>{t.lastWeight(formatWeight(profile.lastWeight.kg, getUnits(), { digits: 2 }), shortDay(profile.lastWeight.date))}</li>
            )}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">{t.noProfile}</p>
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
  const t = useT().data.ont
  if (props.dates.length === 0) return null
  return (
    <div className="mt-1 flex flex-col gap-1 rounded-md border border-dashed p-2">
      <span>{t.conflict(props.what, plural(props.dates.length, t.dates), dates(props.dates))}</span>
      <NativeSelect aria-label={props.label} value={props.value} onChange={(e) => props.onChange(e.target.value as 'skip' | 'replace')}>
        <NativeSelectOption value="skip">{t.skip}</NativeSelectOption>
        <NativeSelectOption value="replace">{props.replace}</NativeSelectOption>
      </NativeSelect>
    </div>
  )
}
