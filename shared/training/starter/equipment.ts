// What a library exercise needs (exercises.ts `needs`): all of its equipment, an empty list for none. Things every home
// has (a wall, a chair, a table, a towel, a rubber band for the fingers) are no equipment. A barbell comes with its plates
// and rack; a bench is adjustable, flat to upright. A lift done with a barbell and with dumbbells is two exercises, so
// `needs` never says "or". The ids are permanent, as the exercises' are.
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
  'bands',
  'hangboard',
  'pinch-block',
  'box',
  'ab-wheel',
  'climbing-wall',
] as const

export type Equipment = (typeof equipment)[number]
