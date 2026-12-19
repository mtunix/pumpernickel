// What other features use of the body: the profile versions (and storing one, the adaptive estimate's), the weight log,
// whether a date has a weigh-in (the reminders), whether a profile or weigh-ins are stored (the setup), reading and
// writing weigh-ins (the ONT import), and for now the tables other features still read or write themselves (phase 5 of
// the restructure plan replaces those) and the list of tables the export takes.
export { waistTables, Weight } from './entities.ts'
export { hasProfile, Profile, profileOn, profileVersions, saveProfile, versionOn } from './profile.ts'
export { hasWeighIn, hasWeighIns, loadWeightLog, putWeighIn, weighInOn, weighIns } from './weight.ts'
export type { WeightInfo, WeightLog } from './weight.ts'
