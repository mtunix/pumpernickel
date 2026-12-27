// What other features use of the activities: the activities of a range (the day energy, the adaptive estimate), the
// Compendium and reading and writing the manual activities (the ONT import). Not the tables: other features read and
// write them through these functions.
export { activitiesFrom, activityIdsAndDates, compendium, compendiumActivity, deleteActivities, insertActivities } from './activities.ts'
export type { DayActivity } from './activities.ts'
