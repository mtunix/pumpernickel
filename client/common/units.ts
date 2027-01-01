// The unit system the app shows (More → Settings, or the first-run setup): metric or imperial. The conversions and
// formatting are in shared/units.ts (shared with the server's messages); this keeps the setting for the whole app
// (kept-setting.ts).
import { isUnitSystem, type UnitSystem } from '../../shared/units.ts'
import { keptSetting } from './kept-setting.ts'

export * from '../../shared/units.ts'

const units = keptSetting<UnitSystem>('units', (text) => (isUnitSystem(text) ? text : 'metric'))

/** The active person's kept on this device, else metric (also with nobody signed in). */
export const storedUnits = units.stored

/** The unit system now, for code outside components (components use useUnits, which renders again on a change). */
export const getUnits = units.get

/** Shows the app in these units from now on (and after the next start). Saving it is the caller's (saveUnits). */
export const setUnits = units.set

/** The unit system shown; the component renders again when it changes. */
export const useUnits = units.use
