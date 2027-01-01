// An amount of a food as it is typed: a number of one of its portions, or an amount in its unit (g, ml, or oz / fl oz
// with imperial). Without React: AmountStep and ItemRows hold one in their state and change its text.
import { foodAmountUnit, inputNumber, parseNumber, type UnitSystem } from '../common/units.ts'
import type { AmountChoice, Portion, Unit } from './diary-types.ts'

/** A unit an amount is typed in, and how many g/ml one of it is (common/units.ts amountUnits). */
type AmountUnit = { label: string; per: number }

export type TypedAmount = {
  portion: Portion | null // text counts these; none: it is an amount in unit
  unit: AmountUnit
  text: string
  /** The choice it was made from, and how that was shown: left so (or typed back), it is this choice, exactly. */
  stored?: { choice: AmountChoice; portion: Portion | null; unit: AmountUnit; text: string }
}

/** A choice as it is shown to be changed, to 2 decimals. stored: one that is kept exactly while it is left as shown. */
export function typedAmount(choice: AmountChoice, portion: Portion | null, food: { unit: Unit }, units: UnitSystem, stored: boolean): TypedAmount {
  const unit = foodAmountUnit(food.unit, units)
  const shown = { portion, unit, text: inputNumber(portion ? (choice.portionCount ?? 1) : choice.amount / unit.per, 2) }
  return { ...shown, stored: stored ? { ...shown, choice } : undefined }
}

/** Whether it stands for the stored choice. */
export const isAsStored = ({ stored, portion, unit, text }: TypedAmount) =>
  stored !== undefined && text === stored.text && unit.label === stored.unit.label && portion?.name === stored.portion?.name

/**
 * The choice typed, its amount in the food's unit (g/ml): NaN when the text is no positive number. It may be over the
 * limit (shared/diary/rules.ts isAmount).
 */
export function choiceOf(typed: TypedAmount): AmountChoice {
  if (isAsStored(typed)) return typed.stored!.choice
  const { portion, unit } = typed
  const number = parseNumber(typed.text)
  const amount = number > 0 ? number * (portion ? portion.amount : unit.per) : NaN
  return portion ? { amount, portionName: portion.name, portionCount: number } : { amount, portionName: null, portionCount: null }
}

/** The portion a choice was logged in, as heavy as it was then (the food's may have changed, or be gone); null: none. */
export const portionOf = ({ amount, portionName, portionCount }: AmountChoice): Portion | null =>
  portionName ? { name: portionName, amount: amount / (portionCount ?? 1) } : null
