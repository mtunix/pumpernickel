import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { api } from './api.ts'
import type { CompendiumActivity, TrainingActivity } from './nutrition-types.ts'

/** Each exercise's activity type and minutes per set, as used for "From training" on the Today page. Load them with reload(). */
export function useTrainingActivities(onError: (message: string) => void) {
  const [settings, setSettings] = useState<TrainingActivity[]>([])
  const [options, setOptions] = useState<CompendiumActivity[]>([])

  function reload() {
    api.get<TrainingActivity[]>('/api/training-activities').then(setSettings)
  }

  useEffect(() => {
    api.get<CompendiumActivity[]>('/api/activities/search').then(setOptions)
  }, [])

  async function save(changed: TrainingActivity) {
    setSettings((list) => list.map((s) => (s.exerciseId === changed.exerciseId ? changed : s)))
    try {
      await api.put(`/api/training-activities/${changed.exerciseId}`, changed)
    } catch (e) {
      onError((e as Error).message)
      reload()
    }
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
  onSave: (changed: TrainingActivity) => void
}) {
  const { setting } = props
  if (!setting) return null
  const known = setting.activityCode === null || props.options.some((o) => o.code === setting.activityCode)
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <NativeSelect
        size="sm"
        className="min-w-0 flex-1"
        aria-label="Counts as activity"
        value={setting.activityCode ?? ''}
        onChange={(e) => props.onSave({ ...setting, activityCode: e.target.value || null })}
      >
        <NativeSelectOption value="">Not counted as activity</NativeSelectOption>
        {!known && <NativeSelectOption value={setting.activityCode!}>Compendium {setting.activityCode}</NativeSelectOption>}
        {props.options.map((option) => (
          <NativeSelectOption key={option.code} value={option.code}>
            {option.description} ({option.met} MET)
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {setting.activityCode !== null && (
        <MinutesInput key={setting.minutesPerSet} minutes={setting.minutesPerSet} onSave={(minutesPerSet) => props.onSave({ ...setting, minutesPerSet })} />
      )}
    </div>
  )
}

/** Minutes per set incl. rest, saved when the field loses focus. */
function MinutesInput(props: { minutes: number; onSave: (minutes: number) => void }) {
  const [value, setValue] = useState(String(props.minutes))

  function save() {
    const minutes = Number(value.replace(',', '.'))
    if (value.trim() === '' || !Number.isFinite(minutes) || minutes < 0) return setValue(String(props.minutes))
    if (minutes !== props.minutes) props.onSave(minutes)
  }

  return (
    <label className="flex shrink-0 items-center gap-1">
      <Input
        aria-label="Minutes per set"
        inputMode="decimal"
        className="h-7 w-14 text-right"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
      />
      min/set
    </label>
  )
}
