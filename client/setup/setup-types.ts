// API shapes of the first run (server/setup/setup.ts).

/** /api/foods/status: when and from what foods.db was built; databaseMissing before the first food import. */
export type FoodsStatus =
  | { databaseMissing: true }
  | {
      databaseMissing: false
      importedAt: string | null
      bls: { version: string | null; rows: number }
      usda?: { version: string | null; rows: number } // missing from a server before USDA
      off: { version: string | null; rows: number }
    }

export type Uses = { training: boolean; nutrition: boolean }

/** GET /api/setup. instanceSteps: the wizard's steps of the instance (the food data) are this person's to see. */
export type Setup = { needed: boolean; uses: Uses | null; instanceSteps: boolean; foods: FoodsStatus }

/** POST /api/setup/starter: how many rows were added. */
export type StarterResult = { groups: number; exercises: number; entries: number }
