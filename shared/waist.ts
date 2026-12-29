// How often a person wants to be asked for the waist: a person's setting (GET/PUT /api/settings). Today shows its fields
// once that many days have passed since the last one (client/body/WaistEntry.tsx).

/** The periods to choose from, in days. */
export const waistPeriods = [7, 14, 28] as const
/** Every so many days, or null: the waist isn't measured at all. */
export type WaistEvery = (typeof waistPeriods)[number] | null
export const defaultWaistEvery = 7

export const isWaistEvery = (value: unknown): value is WaistEvery => value === null || waistPeriods.includes(value as (typeof waistPeriods)[number])
