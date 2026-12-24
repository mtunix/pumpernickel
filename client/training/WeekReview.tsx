// Last week's training in Monday's check-in (energy/CheckInCard.tsx), a row of its list: the days trained, the muscle
// groups below the weekly zone, new personal records and the exercises in a stall (server/training/review.ts).
import { usePageData } from '../common/page-data.ts'
import { formatNumber, useUnits } from '../common/units.ts'
import { useT } from '../i18n/index.ts'
import { type Band, bandOrderOf } from '../../shared/training/bands.ts'
import { setLabel, settingText, weeklyZone } from './sets.ts'
import type { Exercise, TrainingReview } from './types.ts'

/** The muscle groups furthest behind, the new records and the longest stalls named; the others are counted (all: This week, History). */
const named = 3

/** losing: the goal of that week was to lose weight, so a stall is holding, unless a lift got weaker. */
export function WeekReview({ review, losing }: { review: TrainingReview; losing: boolean }) {
  const t = useT().today.checkIn.training
  const { days, bests, stalled } = review
  const below = review.groups.filter((group) => group.setsDone < weeklyZone.min).sort((a, b) => a.setsDone - b.setsDone)
  const groups = below.slice(0, named).map((group) => `${group.name} ${formatNumber(group.setsDone)}`)
  const longest = [...stalled].sort((a, b) => b.sessions - a.sessions).slice(0, named)
  const stalls = t.andMore(longest.map(({ name, sessions }) => t.stalled(name, sessions)).join('; '), stalled.length - longest.length)
  return (
    <>
      <dt className="text-muted-foreground">{t.title}</dt>
      <dd aria-label={t.lastWeek}>
        <span className="block font-medium">{t.days(days.done, days.planned)}</span>
        {days.done > 0 && below.length > 0 && (
          <span className="block text-muted-foreground">{t.below(weeklyZone.min, t.andMore(groups.join(', '), below.length - groups.length))}</span>
        )}
        {bests.length > 0 && <Bests bests={bests} />}
        {stalls && <span className="block text-muted-foreground">{losing && !review.weaker ? t.held(stalls) : t.noProgress(stalls)}</span>}
      </dd>
    </>
  )
}

/** The new records, each by what its exercise logs (seconds, bands that help, its setting), once that is loaded. */
function Bests({ bests }: { bests: TrainingReview['bests'] }) {
  const exercises = usePageData<Exercise[]>('/api/exercises')
  const bands = usePageData<Band[]>('/api/bands')
  const units = useUnits()
  const t = useT().today.checkIn.training
  if ((!exercises.data && !exercises.failed) || (!bands.data && !bands.failed)) return null
  const labels = bests.slice(0, named).map((best) => {
    const exercise = exercises.data?.find((exercise) => exercise.id === best.exerciseId)
    if (!exercise) return best.name // offline, never loaded: what its reps count isn't known
    const set = setLabel(best, exercise.measure, units, bands.data ?? [], bandOrderOf(exercise) === 'least help first')
    return [`${best.name} ${set}`, settingText(best.setting, exercise.setting)].filter(Boolean).join(' · ')
  })
  return <span className="block">{t.newBests(t.andMore(labels.join(', '), bests.length - labels.length))}</span>
}
