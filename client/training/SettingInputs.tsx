import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useT } from '../i18n/index.ts'
import { fieldText, parseSetting } from './sets.ts'
import type { Setting } from './types.ts'

/**
 * What makes an exercise harder without kg (feet to hands, cm, less is harder, 5 per level-up): the Training screen
 * asks for its value per day. Saved when a field is left or the direction changes; an empty name is none, an empty step
 * none. Used on More → Exercises and, to add one, on the Training screen.
 */
export function SettingInputs(props: { setting: Setting | null; onSave: (setting: Setting | null) => Promise<boolean>; autoFocus?: boolean }) {
  const t = useT().exercises.setting
  const [name, setName] = useState(props.setting?.name ?? '')
  const [unit, setUnit] = useState(props.setting?.unit ?? '')
  const [harder, setHarder] = useState<Setting['harder']>(props.setting?.harder ?? 'less')
  const [step, setStep] = useState(fieldText(props.setting?.step ?? null))
  const parsedStep = parseSetting(step)
  const stepOk = parsedStep === null || (parsedStep !== undefined && parsedStep > 0)

  function reset() {
    setName(props.setting?.name ?? '')
    setUnit(props.setting?.unit ?? '')
    setHarder(props.setting?.harder ?? 'less')
    setStep(fieldText(props.setting?.step ?? null))
  }

  async function save(changed: Partial<Setting> = {}) {
    if (!stepOk) return
    const next: Setting = { name: name.trim(), unit: unit.trim(), harder, step: parsedStep ?? null, ...changed }
    const setting = next.name ? next : null
    const old = props.setting
    const same =
      setting?.name === old?.name && setting?.unit === old?.unit && setting?.harder === old?.harder && (setting?.step ?? null) === (old?.step ?? null)
    if (same || (!setting && !old)) return
    if (!(await props.onSave(setting))) reset()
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
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => save()}
      />
      {name.trim() && (
        <>
          <Input
            aria-label={t.unit}
            placeholder={t.unitPlaceholder}
            className="h-8 w-24 bg-background text-sm text-foreground"
            maxLength={12}
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            onBlur={() => save()}
          />
          <NativeSelect
            size="sm"
            aria-label={t.direction}
            value={harder}
            onChange={(e) => {
              const value = e.target.value as Setting['harder']
              setHarder(value)
              save({ harder: value })
            }}
          >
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
              aria-invalid={!stepOk}
              value={step}
              onChange={(e) => setStep(e.target.value)}
              onBlur={() => save()}
            />
          </label>
        </>
      )}
    </div>
  )
}
