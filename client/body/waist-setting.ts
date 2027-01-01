// How often the person wants to be asked for the waist, if at all (More → Settings, also asked in the setup): kept on
// the device (common/kept-setting.ts), so that Today shows the right fields at once, also offline.
import { defaultWaistEvery, isWaistEvery, type WaistEvery } from '../../shared/waist.ts'
import { keptSetting } from '../common/kept-setting.ts'

const waistEvery = keptSetting<WaistEvery>(
  'waist-every',
  (text) => {
    const value = text === 'off' ? null : Number(text)
    return isWaistEvery(value) ? value : defaultWaistEvery
  },
  { write: (value) => (value === null ? 'off' : String(value)) },
)

/** The active person's setting kept on this device ("off": not measured), else the default. */
export const storedWaistEvery = waistEvery.stored

/** Uses this setting from now on (and after the next start). Saving it is the caller's. */
export const setWaistEvery = waistEvery.set

/** Every how many days the person is asked for the waist, null: never; the component renders again when it changes. */
export const useWaistEvery = waistEvery.use
