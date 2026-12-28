// The routes of the features, registered once for whoever answers requests: the server (app.ts, on Express) and the app
// without a server (standalone/, on a router of its own in the browser). A route registered here is in both; what only a
// server has (signing in, the food import, the ONT import, the reminders) app.ts adds. This file and all it loads run
// without Node (scripts/architecture.test.ts).
import type { Express } from 'express'
import { registerActivityRoutes } from './activities/activities.routes.ts'
import { registerAdaptiveRoutes } from './energy/adaptive.routes.ts'
import { registerBodyRoutes } from './body/body.routes.ts'
import { registerComboRoutes } from './diary/combos.routes.ts'
import { registerDiaryRoutes } from './diary/diary.routes.ts'
import { yourFoodsHook } from './diary/your-foods.ts'
import { registerRecipeRoutes } from './diary/recipes.routes.ts'
import { registerEnergyRoutes } from './energy/energy.routes.ts'
import { registerExportRoutes } from './export/export.routes.ts'
import { currentFoodCountry, envFoodCountry } from './food-data/country.ts'
import { registerFoodCountryRoutes } from './food-data/country.routes.ts'
import { registerNutritionHistoryRoutes } from './energy/nutrition-history.routes.ts'
import { registerSetupRoutes } from './setup/setup.routes.ts'
import { registerSupplementRoutes } from './supplements/supplements.routes.ts'
import { registerBandRoutes } from './training/bands.routes.ts'
import { registerGymRoutes } from './training/gyms.routes.ts'
import { registerExerciseRoutes } from './training/exercises.routes.ts'
import { registerLogRoutes } from './training/log.routes.ts'
import { trainingDates } from './training/index.ts'
import { registerPlanRoutes } from './training/plan.routes.ts'
import { registerRecordRoutes } from './training/records.routes.ts'
import { registerSettingRoutes } from './training/setting.routes.ts'
import { registerSkillRoutes } from './training/skills.routes.ts'
import { registerWaistRoutes } from './body/waist.routes.ts'
import { registerFoodRoutes, type FoodOptions } from './food-data/foods.routes.ts'
import { registerAppSettingsRoutes, type SettingsOptions } from './settings/settings.routes.ts'
import { requestEm } from './platform/request-em.ts'

export type FeatureOptions = {
  /** Where the food data comes from: foods.db opened, fetch for Open Food Facts, FOOD_COUNTRY. */
  foods: Omit<FoodOptions, 'dbPath'>
  /** Told the language setting whenever it is stored (PUT /api/settings). */
  languageChanged?: SettingsOptions['languageChanged']
}

/**
 * Registers every feature's routes on app, which hands each request on with its EntityManager and locale (app.ts,
 * standalone/app.ts). Returns the food country in force, for the routes that need it besides.
 */
export function registerFeatures(app: Express, { foods, languageChanged }: FeatureOptions) {
  registerExportRoutes(app)
  registerExerciseRoutes(app)
  registerPlanRoutes(app)
  registerLogRoutes(app)
  registerRecordRoutes(app)
  registerSettingRoutes(app)
  registerSkillRoutes(app)
  registerBandRoutes(app)
  registerGymRoutes(app)
  registerBodyRoutes(app)
  registerActivityRoutes(app)
  registerEnergyRoutes(app)
  // The food country: stored in the app, else FOOD_COUNTRY (foods.envCountry), else Germany; asked per request.
  const countryDefault = envFoodCountry(foods.envCountry)
  registerFoodCountryRoutes(app, countryDefault)
  const country = async () => (await currentFoodCountry(requestEm(), countryDefault)).country
  const { refFood, foodsStatus } = registerFoodRoutes(app, { yours: yourFoodsHook(), country, ...foods })
  registerDiaryRoutes(app, { refFood })
  registerRecipeRoutes(app, { refFood })
  registerComboRoutes(app, { refFood })
  registerAdaptiveRoutes(app)
  registerNutritionHistoryRoutes(app)
  registerWaistRoutes(app)
  registerSupplementRoutes(app, { trainingDates })
  registerSetupRoutes(app, { foodsStatus })
  registerAppSettingsRoutes(app, { languageChanged })
  return { country }
}
