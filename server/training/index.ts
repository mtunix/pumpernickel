// What other features use of the training: the training days (the supplements taken on them, for the check-in and the
// reminders), a week in short (the check-in), what "From training" is worked out from and each exercise's activity
// (activities), adding the starter content and whether exercises or sets are stored (the setup), and the lists of
// tables the export takes. Not the tables: other features read and write them through these functions.
export { bandTables, climbTables, logTables, planTables, recordTables, settingTables } from './entities.ts'
export { exerciseActivities, hasExercisesOrSets, setExerciseActivity } from './exercises.ts'
export { trainingDates, trainingSources, trainingSourcesFrom } from './log.ts'
export { trainingReview } from './review.ts'
export { addStarter, isLibraryExercise } from './starter.ts'
export type { StarterRequest } from './starter.ts'
