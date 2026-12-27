// The Training screen's lines (TrainingPage.tsx): the day's progress, an exercise still to do, done or skipped. Also
// what the exercise card (EntryCard.tsx) shows the same way: whether an exercise is done, its target, its badges and
// today's new best.
import { ChevronRight, CircleCheck, Plus, Trophy, Undo2, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useT } from '../../i18n/index.ts'
import { isDone as setsAreDone, newRecord, rankingOf, setRange } from '../../../shared/training/rules.ts'
import { detailsLabel, notesSets, setsLabel, settingText } from '../sets.ts'
import { type Band, bandOrderOf } from '../../../shared/training/bands.ts'
import type { ClimbedBefore, Gym } from '../../../shared/training/climbs.ts'
import { climbsText, newBestOf } from '../gyms.ts'
import type { DayEntry, Exercise } from '../types.ts'

export const isDone = (entry: DayEntry) => setsAreDone(entry.setsDone, entry.sets)

/** The day's progress: a segment per exercise that counts, filled once it is done. */
export function DaySegments({ entries }: { entries: DayEntry[] }) {
  const done = entries.filter(isDone).length
  const t = useT()
  return (
    <div
      role="progressbar"
      aria-label={t.training.progress(done, entries.length)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round((done / entries.length) * 100)}
      className="flex gap-0.5 px-3"
    >
      {entries.map((entry, i) => (
        <span key={entry.exerciseId} className={cn('h-1 flex-1 rounded-full', i < done ? 'bg-success' : 'bg-success/20')} />
      ))}
    </div>
  )
}

/** "4 × 4–8", "1 × session", "" (an extra). */
export const targetOf = (entry: DayEntry) => [entry.sets, entry.reps].filter(Boolean).join(' × ')

/** Today's set that beat the record before today, at today's setting (null: none); sets with bands rank by them, as the exercise takes them. */
export function recordOf(entry: DayEntry, exercise: Exercise | undefined, bands: readonly Band[]) {
  if (!notesSets(exercise?.track)) return null
  const todaysSets = entry.details.map((detail) => ({ ...detail, setting: entry.setting?.value ?? null }))
  return newRecord(todaysSets, entry.best ?? null, rankingOf(exercise, bands))
}

/** How far an exercise is: a check when done, an arc for the sets done so far, a dashed ring before the first. */
function StatusRing({ entry }: { entry: DayEntry }) {
  const t = useT()
  if (isDone(entry)) return <CircleCheck role="img" aria-label={t.training.done} className="size-5 shrink-0 fill-success text-success-foreground" />
  const { min } = setRange(entry.sets)
  const share = Math.min(entry.setsDone / Math.max(min, 1), 1)
  const length = 2 * Math.PI * 8
  return (
    <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden="true">
      <circle
        cx="10"
        cy="10"
        r="8"
        fill="none"
        strokeWidth="2.5"
        className={cn(share ? 'stroke-success/20' : 'stroke-border')}
        strokeDasharray={share ? undefined : '3 2.5'}
      />
      {share > 0 && (
        <circle
          cx="10"
          cy="10"
          r="8"
          fill="none"
          strokeWidth="2.5"
          className="stroke-success"
          strokeDasharray={`${share * length} ${length}`}
          transform="rotate(-90 10 10)"
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

export function NameBadges({ entry, record = false }: { entry: DayEntry; record?: boolean }) {
  const t = useT()
  return (
    <>
      {entry.optional && <Badge variant="outline">{t.common.optional}</Badge>}
      {entry.extra && <Badge variant="secondary">{entry.insteadOf === undefined ? t.training.badges.extra : t.training.badges.swappedIn}</Badge>}
      {record && (
        <Badge>
          <Trophy /> {t.training.badges.newBest}
        </Badge>
      )}
    </>
  )
}

const rowButton = 'flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:underline'

/** An exercise still to do in one line: tapping it brings it up; one without reps to note logs a set from here. */
export function LaterRow({
  entry,
  exercise,
  loading,
  onOpen,
  onLogSet,
}: {
  entry: DayEntry
  exercise?: Exercise
  loading: boolean // the exercises are not known yet
  onOpen: () => void
  onLogSet: () => void
}) {
  const quick = !loading && (exercise?.track ?? 'sets') === 'sets'
  const t = useT()
  const setting = settingText(entry.setting?.value, exercise?.setting)
  const summary = [entry.setsDone ? setsLabel(entry.setsDone, entry.sets) : targetOf(entry), setting].filter(Boolean).join(' · ')
  return (
    <li aria-label={entry.name} className="flex items-center gap-2.5 pr-2 pl-3.5">
      <StatusRing entry={entry} />
      <button data-row={entry.exerciseId} type="button" className={rowButton} onClick={onOpen}>
        <span className="truncate font-semibold">{entry.name}</span>
        <NameBadges entry={entry} />
        {summary && <span className="truncate text-muted-foreground before:mr-1 before:content-['·']">{summary}</span>}
      </button>
      {quick ? (
        <Button
          data-log={entry.exerciseId}
          variant="outline"
          size="icon-lg"
          className="rounded-full text-primary"
          aria-label={t.training.logSetOf(entry.setsDone + 1, entry.name)}
          onClick={onLogSet}
        >
          <Plus />
        </Button>
      ) : (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
    </li>
  )
}

/** A done exercise, what was done below its name, in full; tapping it opens it here, to correct or add a set. */
export function DoneRow({
  entry,
  exercise,
  bands,
  gyms,
  climbedBefore,
  onOpen,
}: {
  entry: DayEntry
  exercise?: Exercise
  bands: readonly Band[]
  gyms: readonly Gym[]
  climbedBefore: ClimbedBefore | undefined // before the day
  onOpen: () => void
}) {
  const measure = exercise?.measure ?? 'reps'
  const t = useT()
  const climbs = entry.climbs ?? []
  const newBest = recordOf(entry, exercise, bands) || newBestOf(gyms, climbs, climbedBefore)
  const sets =
    climbsText(climbs, gyms) ||
    detailsLabel(entry.details, measure, undefined, bands, bandOrderOf(exercise) === 'least help first') ||
    setsLabel(entry.setsDone, entry.sets)
  const summary = [sets, settingText(entry.setting?.value, exercise?.setting)].filter(Boolean).join(' · ')
  return (
    <li aria-label={entry.name} className="flex items-center gap-2.5 pr-3 pl-3.5">
      <StatusRing entry={entry} />
      <button
        data-row={entry.exerciseId}
        type="button"
        aria-expanded={false}
        className="flex min-h-11 min-w-0 flex-1 flex-col justify-center py-1.5 text-left outline-none focus-visible:underline"
        onClick={onOpen}
      >
        <span className="flex max-w-full flex-wrap items-center gap-x-2">
          <span className="min-w-0 font-semibold wrap-break-word">{entry.name}</span>
          <NameBadges entry={entry} />
          {newBest && <Trophy role="img" aria-label={t.training.badges.newBest} className="size-4 shrink-0 text-success" />}
        </span>
        <span className="text-[13px] leading-tight text-muted-foreground tabular-nums">{summary}</span>
      </button>
    </li>
  )
}

/** A skipped exercise, with the sets logged before it was (swapped halfway): they stay. swapped: undoing takes the swap back, not just the skip. */
export function SkippedRow({ entry, swapped, onUndo }: { entry: DayEntry; swapped: boolean; onUndo: () => void }) {
  const t = useT()
  return (
    <li aria-label={entry.name} className="flex min-h-11 items-center gap-2.5 pr-2 pl-3.5 text-muted-foreground">
      <X className="size-5 shrink-0 rounded-full border-2 border-dashed p-0.5" aria-hidden="true" />
      <span className="min-w-0 flex-1 py-1.5">
        <span className="block truncate font-semibold">{entry.name}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs whitespace-nowrap tabular-nums">
          <Badge variant="outline">{t.training.badges.skipped}</Badge>
          {entry.setsDone > 0 && <span>{t.sets.done(entry.setsDone)}</span>}
        </span>
      </span>
      <Button variant="ghost" size="sm" onClick={onUndo}>
        <Undo2 /> {swapped ? t.training.undoSwap : t.training.undoSkip}
      </Button>
    </li>
  )
}
