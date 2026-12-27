// The end of the day on the Training screen (TrainingPage.tsx): how hard it felt and the day's note (DayNote.tsx).
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { useT } from '../../i18n/index.ts'
import { DayNote } from './DayNote.tsx'
import type { Day, Effort, Exercise } from '../types.ts'

/**
 * The end of the day: how hard it felt (session RPE 1–10), asked once sets are done: one row per exercise with its own
 * effort (bouldering), one for all the others; tapping the chosen number again clears it. And the day's note.
 */
export function FinishCard({
  day,
  exercises,
  onSaveEffort,
  onSaveNote,
}: {
  day: Day
  exercises: Exercise[]
  onSaveEffort: (exerciseId: number, rpe: number | null) => void
  onSaveNote: (note: string) => Promise<boolean> // false: refused
}) {
  const efforts = day.efforts ?? []
  const t = useT().training.effort
  const own = (exerciseId: number) => exercises.find((e) => e.id === exerciseId)?.ownEffort ?? false
  const given = (exerciseId: number) => efforts.some((e) => e.exerciseId === exerciseId)
  const rows: { exerciseId: number; label: string }[] = day.entries
    .filter((entry) => own(entry.exerciseId) && (entry.setsDone > 0 || given(entry.exerciseId)))
    .map((entry) => ({ exerciseId: entry.exerciseId, label: entry.name }))
  if (day.entries.some((entry) => !own(entry.exerciseId) && entry.setsDone > 0) || given(0))
    rows.push({ exerciseId: 0, label: rows.length ? t.rest : t.training })
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-2.5">
        {rows.map((row) => (
          <EffortRow
            key={row.exerciseId}
            // one row for all: just "Effort"
            label={row.label}
            shown={rows.length === 1 && row.exerciseId === 0 ? t.effort : row.label}
            effort={efforts.find((e) => e.exerciseId === row.exerciseId)}
            onSave={(rpe) => onSaveEffort(row.exerciseId, rpe)}
          />
        ))}
        <DayNote note={day.note} onSave={onSaveNote} />
      </CardContent>
    </Card>
  )
}

function EffortRow({ label, shown, effort, onSave }: { label: string; shown: string; effort: Effort | undefined; onSave: (rpe: number | null) => void }) {
  const t = useT().training.effort
  return (
    <div role="group" aria-label={t.group(label)} className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold">{shown}</span>
        <span className="text-xs text-muted-foreground">{effort ? t.given(effort.rpe, t.words[effort.rpe]) : t.ask}</span>
      </div>
      <div className="grid grid-cols-10 gap-0.5">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((rpe) => (
          <button
            key={rpe}
            type="button"
            aria-pressed={effort?.rpe === rpe}
            aria-label={`RPE ${rpe}`}
            onClick={() => onSave(effort?.rpe === rpe ? null : rpe)}
            className={cn(
              'h-8 rounded-md border text-sm font-medium tabular-nums transition-colors',
              effort?.rpe === rpe ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
            )}
          >
            {rpe}
          </button>
        ))}
      </div>
    </div>
  )
}
