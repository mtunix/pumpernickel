// What other features use of the body: the profile versions (and storing one, the adaptive estimate's), the weight
// log, writing a weigh-in (the ONT import), and for now the tables other features still read or write themselves
// (phase 5 of the restructure plan replaces those) and the list of tables the export takes.
export { waistTables, Weight } from './entities.ts'
export { Profile, profileOn, profileVersions, saveProfile, versionOn } from './profile.ts'
export { loadWeightLog, putWeighIn } from './weight.ts'
export type { WeightInfo, WeightLog } from './weight.ts'
