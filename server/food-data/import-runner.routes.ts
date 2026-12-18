// GET/POST /api/foods/import: the food import's state, and an admin starting one (import-runner.ts runs it).
import type { Express } from 'express'
import type { FoodCountry } from './countries.ts'
import type { FoodImportRunner, ImportTrigger } from './import-runner.ts'
import { t } from '../../shared/i18n/index.ts'
import { requireAdmin } from '../auth/index.ts'

/**
 * GET /api/foods/import → ImportStatus; POST { trigger?: 'manual' | 'country' } starts one (202), 409 while one
 * runs or when imports are off (FOOD_IMPORT=off). country: the food country in force. Without a runner (tests,
 * or no foods.db path) the import is off.
 */
export function registerFoodImportRoutes(app: Express, runner: FoodImportRunner | undefined, country: () => FoodCountry | Promise<FoodCountry>) {
  app.get('/api/foods/import', (_req, res) => {
    res.json(runner?.status() ?? { state: 'idle', mode: 'off' })
  })

  app.post('/api/foods/import', requireAdmin, async (req, res) => {
    const trigger: ImportTrigger = req.body?.trigger === 'country' ? 'country' : 'manual'
    const result = runner?.start(trigger, await country()) ?? { started: false, reason: 'off' }
    if (result.started) return res.status(202).json(runner!.status())
    const error = result.reason === 'off' ? t().foodImport.off : t().foodImport.running
    res.status(409).json({ error, ...(runner?.status() ?? { state: 'idle', mode: 'off' }) })
  })
}
