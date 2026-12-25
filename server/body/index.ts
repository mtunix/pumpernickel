// What other features use of the body: the profile versions (and storing one, the adaptive estimate's), the weight log,
// whether a date has a weigh-in (the reminders), whether a profile or weigh-ins are stored (the setup), reading and
// writing weigh-ins (the ONT import), the type of a profile version (the energy) and the list of tables the export
// takes. Not the tables: other features read and write them through these functions.
export { waistTables } from './entities.ts'
export { hasProfile, profileOn, profileVersions, saveProfile, versionOn } from './profile.ts'
export type { Profile } from './profile.ts'
export { hasWeighIn, hasWeighIns, loadWeightLog, putWeighIn, putWeighIns, weighIns } from './weight.ts'
export type { WeightInfo, WeightLog } from './weight.ts'
