// The muscle groups a new install starts with: the ones the 8–12 sets a week zone is usually counted for, plus the two
// a climber needs. Plain data, also imported by the client (the library sheet's group filter).

export const starterGroups = [
  'Chest',
  'Shoulders',
  'Triceps',
  'Back & lats',
  'Biceps',
  'Quads',
  'Glutes',
  'Hamstrings',
  'Calves',
  'Core',
  'Fingers & forearms',
  'Rotator cuff',
] as const

export type StarterGroup = (typeof starterGroups)[number]
