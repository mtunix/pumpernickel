import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { api } from '../../common/api.ts'
import type { useChangesInTurn } from '../../common/in-turn.ts'
import { usePageData } from '../../common/page-data.ts'
import { useDraft } from '../../common/use-draft.ts'
import { useT } from '../../i18n/index.ts'
import type { CompendiumActivity, TrainingActivity } from '../../energy/nutrition-types.ts'
import { formatNumber, inputNumber, parseNumber } from '../../common/units.ts'

const noOptions: CompendiumActivity[] = []

/**
 * Each exercise's activity type and minutes per set, as used for "From training" on the Today page. Load them again with
 * reload(). changeInTurn: the page's, by the exercise's url.
 */
export function useTrainingActivities(onError: (message: string) => void, changeInTurn: ReturnType<typeof useChangesInTurn>['change']) {
  const read = usePageData<TrainingActivity[]>('/api/training-activities')
  const [settings, setSettings] = useState<TrainingActivity[]>([])
  useEffect(() => {
    if (read.data) setSettings(read.data) // changed here at once, before the server has it
  }, [read.data])
  const options = usePageData<CompendiumActivity[]>('/api/activities/search').data ?? noOptions
  const reload = read.reload

  async function save(changed: TrainingActivity) {
    const before = settings.find((s) => s.exerciseId === changed.exerciseId)
    setSettings((list) => list.map((s) => (s.exerciseId === changed.exerciseId ? changed : s)))
    // Through the hook's save: no read answered before it then replaces it (a refusal is read again).
    let refusal = ''
    const send = () => api.put(`/api/training-activities/${changed.exerciseId}`, changed)
    const request = changeInTurn(`/api/exercises/${changed.exerciseId}`, send).catch((e: Error) => {
      refusal = e.message
      throw e
    })
    const saved = await read.save(request, { reload: false })
    if (saved) return true
    onError(refusal)
    setSettings((list) => list.map((s) => (s === changed && before ? before : s)))
    return false
  }

  return {
    options,
    of: (exerciseId: number) => settings.find((s) => s.exerciseId === exerciseId),
    save,
    reload,
  }
}

export function ExerciseActivityFields(props: {
  setting: TrainingActivity | undefined
  options: CompendiumActivity[]
  onSave: (changed: TrainingActivity) => Promise<boolean> // false: refused
}) {
  const t = useT().exercises.activity
  const { setting } = props
  if (!setting) return null
  const known = setting.activityCode === null || props.options.some((o) => o.code === setting.activityCode)
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <NativeSelect
        size="sm"
        className="min-w-0 flex-1"
        aria-label={t.label}
        value={setting.activityCode ?? ''}
        onChange={(e) => props.onSave({ ...setting, activityCode: e.target.value || null })}
      >
        <NativeSelectOption value="">{t.none}</NativeSelectOption>
        {!known && <NativeSelectOption value={setting.activityCode!}>{t.compendium(setting.activityCode!)}</NativeSelectOption>}
        {props.options.map((option) => (
          <NativeSelectOption key={option.code} value={option.code}>
            {t.withMet(option.description, formatNumber(option.met, { digits: 2 }))}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {setting.activityCode !== null && (
        <MinutesInput minutes={setting.minutesPerSet} onSave={(minutesPerSet) => props.onSave({ ...setting, minutesPerSet })} />
      )}
    </div>
  )
}

/** Minutes per set incl. rest, saved when the field loses focus. */
function MinutesInput(props: { minutes: number; onSave: (minutes: number) => Promise<boolean> }) {
  const t = useT().exercises.activity
  const { field } = useDraft({ minutes: inputNumber(props.minutes) }, ({ minutes }) => props.onSave(parseNumber(minutes)), {
    tidy({ minutes: text }, saved) {
      const minutes = parseNumber(text)
      return Number.isFinite(minutes) && minutes >= 0 ? { minutes: inputNumber(minutes) } : saved
    },
  })
  return (
    <label className="flex shrink-0 items-center gap-1">
      <Input aria-label={t.minutes} inputMode="decimal" className="h-7 w-14 text-right" {...field('minutes')} />
      {t.perSet}
    </label>
  )
}
