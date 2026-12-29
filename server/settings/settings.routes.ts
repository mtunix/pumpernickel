// GET/PUT /api/settings: the settings of More → Settings (the units, the language & format, the theme, the rest
// timer and how often the waist is measured), how the sets of secondary muscle groups count (More → Plan) and what equipment you usually have (More →
// Exercises), read and stored through settings.ts.
import type { Express } from 'express'
import { isLanguageSetting, type LanguageSetting } from '../../shared/locale.ts'
import { requestEm } from '../platform/request-em.ts'
import { isThemeId } from '../../shared/theme.ts'
import { isSecondarySets } from '../../shared/training/week.ts'
import { equipmentIn, equipmentProblem, equipmentText } from '../../shared/training/starter/equipment.ts'
import { isUnitSystem } from '../../shared/units.ts'
import { isWaistEvery } from '../../shared/waist.ts'
import { isRestTimer } from '../../shared/training/rest.ts'
import type { EntityManager } from '@mikro-orm/core'
import { languageSettingOf, restTimerOf, secondarySetsOf, setSetting, themeOf, unitsOf, usualKitOf, waistEveryOf } from './settings.ts'

/** The settings as GET/PUT /api/settings send them. */
const settings = async (em: EntityManager) => ({
  units: await unitsOf(em),
  language: await languageSettingOf(em),
  theme: await themeOf(em),
  restTimer: await restTimerOf(em),
  secondarySets: await secondarySetsOf(em),
  equipment: await usualKitOf(em),
  waistEvery: await waistEveryOf(em),
})

export type SettingsOptions = {
  /** Told the language & format whenever it is stored (main.ts keeps the food import's language with it). */
  languageChanged?: (setting: LanguageSetting) => void
}

export function registerAppSettingsRoutes(app: Express, options: SettingsOptions = {}) {
  app.get('/api/settings', async (_req, res) => {
    res.json(await settings(requestEm()))
  })

  // Takes the settings to change: { units: 'metric' | 'imperial', language: 'auto' | 'en-GB' | 'en-US' | 'de-DE',
  // theme: a theme id, restTimer: 'off' | 'silent' | 'sound', secondarySets: 'full' | 'half',
  // equipment: a list of equipment ids, or null for everything, waistEvery: 7 | 14 | 28 (days), or null for never }.
  app.put('/api/settings', async (req, res) => {
    const { units, language, theme, restTimer, secondarySets, equipment, waistEvery } = req.body ?? {}
    if (units !== undefined && !isUnitSystem(units)) return res.status(400).json({ error: 'units is metric or imperial.' })
    if (language !== undefined && !isLanguageSetting(language)) return res.status(400).json({ error: 'language is auto, en-GB, en-US or de-DE.' })
    if (theme !== undefined && !isThemeId(theme)) return res.status(400).json({ error: 'theme is a theme id: lower-case letters, digits and "-".' })
    if (restTimer !== undefined && !isRestTimer(restTimer)) return res.status(400).json({ error: 'restTimer is off, silent or sound.' })
    if (secondarySets !== undefined && !isSecondarySets(secondarySets)) return res.status(400).json({ error: 'secondarySets is full or half.' })
    if (waistEvery !== undefined && !isWaistEvery(waistEvery)) return res.status(400).json({ error: 'waistEvery is 7, 14 or 28 days, or null.' })
    const noKit = equipmentProblem(equipment)
    if (noKit) return res.status(400).json({ error: noKit })
    const em = requestEm()
    if (units !== undefined) await setSetting(em, 'units', units)
    if (language !== undefined) {
      await setSetting(em, 'language', language)
      options.languageChanged?.(language)
    }
    if (theme !== undefined) await setSetting(em, 'theme', theme)
    if (restTimer !== undefined) await setSetting(em, 'rest_timer', restTimer)
    if (secondarySets !== undefined) await setSetting(em, 'secondary_sets', secondarySets)
    if (equipment !== undefined) await setSetting(em, 'equipment', equipment && equipmentIn(equipmentText(equipment)))
    if (waistEvery !== undefined) await setSetting(em, 'waist_every', waistEvery)
    res.json(await settings(em))
  })
}
