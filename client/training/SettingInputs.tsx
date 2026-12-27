import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useDraft } from '../common/use-draft.ts'
import { useT } from '../i18n/index.ts'
import { fieldText, parseSetting } from './sets.ts'
import type { Setting } from './types.ts'

/** None, or more than 0 (undefined: no number). */
const isStep = (step: number | null | undefined) => step === null || (step !== undefined && step > 0)

/**
 * What makes an exercise harder without kg (feet to hands, cm, less is harder, 5 per level-up): the Training screen
 * asks for its value per day. Saved when a field is left or the direction changes; an empty name is none, an empty step
 * none. Used on More → Exercises and, to add one, on the Training screen.
 */
export function SettingInputs(props: { setting: Setting | null; onSave: (setting: Setting | null) => Promise<boolean>; autoFocus?: boolean }) {
  const t = useT().exercises.setting
  const { setting } = props
  const saved = { name: setting?.name ?? '', unit: setting?.unit ?? '', harder: setting?.harder ?? 'less', step: fieldText(setting?.step ?? null) }
  const { values, field, set } = useDraft(saved, save, {
    valid: ({ step }) => isStep(parseSetting(step)),
    tidy: ({ name, unit, harder, step }) => ({ name: name.trim(), unit: unit.trim(), harder, step: fieldText(parseSetting(step) ?? null) }),
  })

  function save({ step, ...named }: typeof saved) {
    if (!named.name) return props.onSave(null)
    // (not typed: as it is, also with more digits than the field shows)
    return props.onSave({ ...named, step: step === saved.step ? (setting?.step ?? null) : (parseSetting(step) ?? null) })
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span className="shrink-0">{t.harderBy}</span>
      <Input
        aria-label={t.name}
        placeholder={t.namePlaceholder}
        className="h-8 min-w-32 flex-1 bg-background text-sm text-foreground"
        maxLength={40}
        autoFocus={props.autoFocus}
        {...field('name')}
      />
      {values.name.trim() && (
        <>
          <Input
            aria-label={t.unit}
            placeholder={t.unitPlaceholder}
            className="h-8 w-24 bg-background text-sm text-foreground"
            maxLength={12}
            {...field('unit')}
          />
          <NativeSelect size="sm" aria-label={t.direction} value={values.harder} onChange={(e) => set({ harder: e.target.value as Setting['harder'] })}>
            <NativeSelectOption value="less">{t.less}</NativeSelectOption>
            <NativeSelectOption value="more">{t.more}</NativeSelectOption>
          </NativeSelect>
          <label className="flex items-center gap-1.5">
            {t.step}
            <Input
              aria-label={t.stepLabel}
              inputMode="decimal"
              placeholder={t.stepPlaceholder}
              className="h-8 w-16 bg-background text-center text-sm text-foreground"
              aria-invalid={!isStep(parseSetting(values.step))}
              {...field('step')}
            />
          </label>
        </>
      )}
    </div>
  )
}
