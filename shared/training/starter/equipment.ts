// Equipment: what a library exercise needs (exercises.ts `needs`) and one of a person's (exercises.equipment), what they
// usually have and what there is on a holiday. What an exercise needs is all of its equipment, an empty list for none.
// Things every home has (a wall, a chair, a table, a towel, a rubber band for the fingers) are no equipment. A barbell
// comes with its plates and rack; a bench is adjustable, flat to upright. A lift done with a barbell and with dumbbells is
// two exercises, so `needs` never says "or". The ids are permanent, as the exercises' are.
export const equipment = [
  'barbell',
  'trap-bar',
  'dumbbells',
  'added-weight', // weights to hang on (belt, vest, plates); in German Zusatzgewicht (Gürtel, Weste, Scheiben)
  'kettlebell',
  'cable',
  'machine', // any of a gym's, a preacher bench too
  'bench',
  'pull-up-bar',
  'dip-bars',
  'rings',
  'pole', // upright and fixed, to hold on to with one hand above the other (human flags); wall bars too
  'bands',
  'hangboard',
  'pinch-block',
  'box',
  'ab-wheel',
  'climbing-wall',
] as const

export type Equipment = (typeof equipment)[number]

const isEquipment = (value: unknown): value is Equipment => (equipment as readonly unknown[]).includes(value)

/** Whether a value sent is a list of equipment (none: an empty list). */
export const isEquipmentList = (value: unknown): value is Equipment[] => Array.isArray(value) && value.every(isEquipment)

/** Why a value sent as equipment is none (400), or undefined: a list, or null for not said; left out it is fine. */
export const equipmentProblem = (value: unknown) =>
  value === undefined || value === null || isEquipmentList(value) ? undefined : 'equipment is a list of equipment ids (none: an empty list), or null.'

/** A list as it is stored: once each, in the list's order, comma-separated; '' for none. */
export const equipmentText = (list: readonly Equipment[]) => equipment.filter((one) => list.includes(one)).join(',')

/** The list stored, or null for NULL (not said). */
export const equipmentIn = (text: string | null | undefined) => (text === null || text === undefined ? null : (text.split(',').filter(Boolean) as Equipment[]))

/** Whether what is needed is all there; have null: everything is. */
export const fits = (needs: readonly Equipment[], have: readonly Equipment[] | null) => !have || needs.every((one) => have.includes(one))
