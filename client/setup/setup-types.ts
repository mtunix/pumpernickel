// API shapes of the first run (server/setup/setup.ts).
import type { FoodStatus } from '../diary/diary-types.ts'

export type Uses = { training: boolean; nutrition: boolean }

/**
 * GET /api/setup. instanceSteps: the wizard's steps of the instance (the food data) are this person's to see; foods: as
 * /api/foods/status.
 */
export type Setup = { needed: boolean; uses: Uses | null; instanceSteps: boolean; foods: FoodStatus }

/** POST /api/setup/starter: how many rows were added. */
export type StarterResult = { groups: number; exercises: number; entries: number }
