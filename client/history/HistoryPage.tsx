import { useT } from '../i18n/index.ts'
import { usePageData } from '../common/page-data.ts'
import { NotLoaded } from '../common/NotLoaded.tsx'
import { NutritionHistory } from '../energy/NutritionHistory.tsx'
import { WaistHistory } from '../body/WaistHistory.tsx'
import { WeightHistory } from '../body/WeightHistory.tsx'
import { ClimbHistory } from '../training/ClimbHistory.tsx'
import { RecordsCard } from '../training/RecordsCard.tsx'
import type { Exercise, History } from '../training/types.ts'
import { ExerciseProgress } from './ExerciseProgress.tsx'
import { GroupWeeks, TrainingDays } from './TrainingWeeks.tsx'

const weekCount = 8
const noExercises: Exercise[] = [] // offline and never loaded: none to pick

export function HistoryPage({ today }: { today: string }) {
  const t = useT().history
  const { data: history, failed, reload } = usePageData<History>(`/api/history/${today}?weeks=${weekCount}`)
  const exercises = usePageData<Exercise[]>('/api/exercises').data ?? noExercises

  return (
    <div className="flex flex-col gap-4">
      <NutritionHistory today={today} />
      <WeightHistory today={today} />
      <WaistHistory today={today} />
      <h2 className="mt-2 font-heading text-lg font-semibold">{t.training.title}</h2>
      {failed && <NotLoaded what={t.training.notLoaded} onRetry={reload} />}
      {history && <GroupWeeks history={history} />}
      {history && <TrainingDays history={history} today={today} />}
      <ClimbHistory today={today} />
      <RecordsCard exercises={exercises} today={today} />
      <ExerciseProgress exercises={exercises} />
    </div>
  )
}
