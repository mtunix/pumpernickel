// The app-wide settings of More → Settings (GET/PUT /api/settings): the units (common/units.ts), the language & format
// (i18n/), the colour theme (common/theme.ts) and the rest timer (training/rest-state.ts). All are kept in localStorage for the first render; the server is
// asked once per start (App), as they may have been changed on another phone. Offline: as kept.
import { isThemeId } from '../../shared/theme.ts'
import type { Equipment } from '../../shared/training/starter/equipment.ts'
import type { SecondarySets } from '../../shared/training/week.ts'
import { isLanguageSetting, type LanguageSetting, setLanguage, storedLanguage } from '../i18n/index.ts'
import { send } from '../offline/http.ts'
import { setThemeId, storedThemeId } from '../common/theme.ts'
import { setRestTimer, storedRestTimer } from '../training/rest-state.ts'
import { isRestTimer, type RestTimer } from '../../shared/training/rest.ts'
import { isUnitSystem, setUnits, storedUnits, type UnitSystem } from '../common/units.ts'

/**
 * The app-wide settings as GET/PUT /api/settings send them. secondarySets and equipment are read where they are
 * used (Plan's VolumeCard, Exercises' KitCard), not kept here: the week and the history come counted.
 */
export type AppSettings = {
  units: UnitSystem
  language: LanguageSetting
  theme: string
  restTimer: RestTimer
  secondarySets: SecondarySets
  equipment: Equipment[] | null
}

/** Shows what the server has (an answer of GET or PUT /api/settings). */
export function applySettings(settings: Partial<AppSettings>) {
  if (isUnitSystem(settings.units)) setUnits(settings.units)
  if (isLanguageSetting(settings.language)) setLanguage(settings.language)
  if (isThemeId(settings.theme)) setThemeId(settings.theme)
  if (isRestTimer(settings.restTimer)) setRestTimer(settings.restTimer)
}

/**
 * Shows what is kept on this device for the active person (or, with nobody signed in, the device's last language and
 * theme): when another person's data is shown (offline/person-data.ts).
 */
export function showStoredPreferences() {
  setUnits(storedUnits())
  setLanguage(storedLanguage())
  setThemeId(storedThemeId())
  setRestTimer(storedRestTimer())
}

/** Asks the server (once per start, App). No answer: the last known stay. */
export async function loadSettings() {
  try {
    applySettings((await (await send('GET', '/api/settings')).json()) as AppSettings)
  } catch {
    // no answer: keep the last known
  }
}
