// What other features use of the activities: the activities of a range (the day energy, the adaptive estimate), the
// Compendium and reading and writing the manual activities (the ONT import), and for now the table the ONT import still
// reads itself (phase 5 of the restructure plan replaces that read).
export { Activity } from './entities.ts'
export { activitiesFrom, activityIdsAndDates, activityIdsOn, compendium, compendiumActivity, deleteActivity, insertActivity } from './activities.ts'
export type { DayActivity } from './activities.ts'
