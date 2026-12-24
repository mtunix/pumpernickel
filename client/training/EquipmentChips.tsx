import { cn } from '@/lib/utils'
import { type Equipment, equipment } from '../../shared/training/starter/equipment.ts'
import { useT } from '../i18n/index.ts'

/** A list of equipment as text, "Barbell, Bench"; none and not said (null) in words. */
export function useEquipmentText() {
  const t = useT().exercises.equipment
  return (list: readonly Equipment[] | null) => (list ? list.map((one) => t.names[one]).join(', ') || t.none : t.notSaid)
}

/**
 * Equipment to tick, as pills: what an exercise needs, what you have, what there is on a holiday. onNone: with a pill
 * for "None needed", so an exercise that needs nothing differs from one that doesn't say (list null).
 */
export function EquipmentChips(props: {
  label: string
  list: readonly Equipment[] | null
  /** Which to show; left out: all */
  of?: readonly Equipment[]
  onChange: (list: Equipment[]) => void
  onNone?: () => void
}) {
  const t = useT().exercises.equipment
  const ticked = props.list ?? []
  return (
    <div role="group" aria-label={props.label} className="flex flex-wrap gap-1">
      {props.onNone && <Chip name={t.noneNeeded} checked={props.list?.length === 0} onChange={props.onNone} />}
      {(props.of ?? equipment).map((one) => (
        <Chip
          key={one}
          name={t.names[one]}
          checked={ticked.includes(one)}
          onChange={() => props.onChange(equipment.filter((other) => ticked.includes(other) !== (other === one)))}
        />
      ))}
    </div>
  )
}

/** A checkbox that looks like a pill, as a muscle group's on Exercises. */
function Chip(props: { name: string; checked: boolean; onChange: () => void }) {
  return (
    <label
      className={cn(
        'cursor-pointer rounded-full border px-2.5 py-0.5 text-[13px] text-foreground transition-colors select-none has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
        props.checked && 'border-primary bg-primary text-primary-foreground',
      )}
    >
      <input type="checkbox" className="sr-only" checked={props.checked} onChange={props.onChange} />
      {props.name}
    </label>
  )
}
