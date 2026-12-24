// What a library exercise needs (exercises.ts `needs`): all of its equipment, an empty list for none. Things every home
// has (a wall, a chair, a table, a towel) are no equipment. A barbell comes with its plates and rack; the kg of a
// weighted pull-up count as dumbbells, as one held between the feet does. A lift done with a barbell and with dumbbells is
// two exercises, so `needs` never says "or". The ids are permanent, as the exercises' are.
export const equipment = [
  'barbell',
  'dumbbells',
  'kettlebell',
  'cable',
  'machine',
  'bench',
  'pull-up-bar',
  'dip-bars',
  'rings',
  'bands',
  'hangboard',
  'pinch-block',
  'box',
  'ab-wheel',
  'climbing-wall',
] as const

export type Equipment = (typeof equipment)[number]
