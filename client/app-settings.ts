// The app-wide settings of More → Settings (GET/PUT /api/settings): the units (units.ts), the language & format
// (i18n/) and the colour theme (theme.ts). All are kept in localStorage for the first render; the server is asked once
// per start (App), as they may have been changed on another phone. Offline: as kept.
import { isThemeId } from '../server/theme.ts'
import { isLanguageSetting, type LanguageSetting, setLanguage } from './i18n/index.ts'
import { send } from './offline/http.ts'
import { setThemeId } from './theme.ts'
import { isUnitSystem, setUnits, type UnitSystem } from './units.ts'

/** The app-wide settings as GET/PUT /api/settings send them. */
export type AppSettings = { units: UnitSystem; language: LanguageSetting; theme: string }

/** Shows what the server has (an answer of GET or PUT /api/settings). */
export function applySettings(settings: Partial<AppSettings>) {
  if (isUnitSystem(settings.units)) setUnits(settings.units)
  if (isLanguageSetting(settings.language)) setLanguage(settings.language)
  if (isThemeId(settings.theme)) setThemeId(settings.theme)
}

/** Asks the server (once per start, App). No answer: the last known stay. */
export async function loadSettings() {
  try {
    applySettings((await (await send('GET', '/api/settings')).json()) as AppSettings)
  } catch {
    // no answer: keep the last known
  }
}
