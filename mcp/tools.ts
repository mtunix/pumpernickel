// The MCP adapter's tools: each wraps one route of the API that a token reaches (server/auth/api-tokens.ts
// tokenRoutes), with an input schema read off the route's own checks (server/diary/*.routes.ts, your-foods.ts
// checkFood, items.ts checkItems, shared/diary/rules.ts amountFrom; server/food-data/foods.routes.ts) and a
// description of the app's rules the model needs (docs/reference.md, "Diary"). The schemas check the shape (names,
// types, a real date (shared/dates.ts isDate), the meal keys) and refuse a field the route doesn't know, and what a
// route would take as something other than asked (foodId with refId, amount with portionName, portionCount without
// portionName: `oneWay`), so nothing is sent for a call that couldn't mean what it says; what the values may be (a
// name not empty, an amount over 0, …) the server checks and answers with its message, which the tool shows (one
// definition of each rule).
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js'
import * as z from 'zod'
import { isDate } from '../shared/dates.ts'
import { nutrientKeys } from '../shared/food-data/item.ts'
import { ApiError, type Api } from './api.ts'

export type Tool = {
  name: string
  description: string
  inputSchema: z.ZodObject
  /** readOnlyHint: a reading tool, the only ones a read token gets (adapter.ts). */
  annotations: ToolAnnotations
  run(input: Record<string, unknown>, api: Api): Promise<unknown>
}

function tool<S extends z.ZodObject>(
  definition: Omit<Tool, 'inputSchema' | 'run'> & { inputSchema: S; run(input: z.infer<S>, api: Api): Promise<unknown> },
): Tool {
  return { ...definition, run: (input, api) => definition.run(input as z.infer<S>, api) }
}

/** What a tool answers: the server's JSON as text, or its refusal as a tool error (ApiError: status and message). */
export async function callTool(tool: Tool, input: Record<string, unknown>, api: Api): Promise<CallToolResult> {
  try {
    return { content: [{ type: 'text', text: JSON.stringify(await tool.run(input, api)) }] }
  } catch (error) {
    if (error instanceof ApiError) return { content: [{ type: 'text', text: error.message }], isError: true }
    throw error
  }
}

// The annotations: all of them reach only the person's own server. A tool that changes something says whether it
// takes something away (MCP's default is that it may) and whether calling it again with the same input changes no more.
const reads: ToolAnnotations = { readOnlyHint: true, openWorldHint: false }
const adds: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
const changes: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const removes: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }

/** The meals of a day, by their keys (server/diary/meals.ts mealKeys). */
const mealKeys = ['breakfast', 'lunch', 'dinner', 'snacks'] as const

/** An id in a path: a positive whole number (a food's foodId, a recipe's, an entry's). */
const id = (what: string) => z.number().int().positive().describe(what)
const date = z.string().refine(isDate, 'A date is a real day, YYYY-MM-DD.').describe('The day, YYYY-MM-DD, in the server’s time zone.')
const meal = z.enum(mealKeys).describe('The meal: breakfast, lunch, dinner or snacks.')
const unit = z.enum(['g', 'ml']).describe('What the food is measured in: g or ml. Its nutrients are per 100 of it, its amounts in it.')
const per100 = 'Per 100 g or 100 ml of the food (its unit): kcal, the rest in grams (salt, not sodium).'

/** Nutrients per 100 of the unit: kcal needed, the others optional (left out: unknown). */
const newNutrients = z
  .strictObject(
    Object.fromEntries(nutrientKeys.map((key) => [key, key === 'kcal' ? z.number() : z.number().nullable().optional()])) as Record<string, z.ZodType>,
  )
  .describe(`${per100} kcal is needed; one left out or null is unknown.`)
/** Nutrients to change: only those given; null makes one unknown (not kcal). */
const changedNutrients = z
  .strictObject(
    Object.fromEntries(nutrientKeys.map((key) => [key, key === 'kcal' ? z.number().optional() : z.number().nullable().optional()])) as Record<
      string,
      z.ZodType
    >,
  )
  .describe(`${per100} Only those given change; null makes one unknown (kcal can't be).`)
const portions = z
  .array(z.strictObject({ name: z.string(), amount: z.number().describe('In the food’s unit.') }))
  .describe('The food’s portions, e.g. [{ "name": "Scheibe", "amount": 40 }]: a name each, and its amount in the food’s unit.')
const barcodes = z.array(z.string()).describe('The barcodes (EAN/UPC digits) on the pack.')

/** Which food, and how much of it: as the diary, recipes and combos take an item. */
const which = {
  foodId: z.number().int().positive().optional().describe('One of your foods: its foodId. Give this or refId.'),
  refId: z
    .string()
    .optional()
    .describe(
      'A generic or product food of search_foods: its id (e.g. "bls:C133000", "off:4006040000000"), copied into your foods the first time. Give this or foodId.',
    ),
  amount: z.number().optional().describe('How much, in the food’s unit (g or ml). Give this, or portionName.'),
  portionName: z.string().optional().describe('One of the food’s portions by its name (a recipe with servings has "Portion"), instead of amount.'),
  portionCount: z.number().optional().describe('How many of portionName (default 1); only with portionName.'),
}

/**
 * Which food and how much, one way each, as the routes take them: with foodId and refId the route takes refId
 * (diary.routes.ts, items.ts checkItems); with amount and portionName the diary takes the portion and a recipe the
 * amount (shared/diary/rules.ts amountFrom, items.ts itemAmount); portionCount without portionName is ignored, and a
 * changed entry with only it stays as it was (changedEntry). Each refused, saying what to give.
 */
function oneWay<S extends z.ZodObject>(schema: S): S {
  const given = (value: unknown, key: string) => (value as Record<string, unknown>)[key] !== undefined
  return schema
    .refine((value) => !(given(value, 'foodId') && given(value, 'refId')), 'Give foodId or refId, not both.')
    .refine((value) => !(given(value, 'amount') && given(value, 'portionName')), 'Give amount, or portionName (and portionCount), not both.')
    .refine((value) => !given(value, 'portionCount') || given(value, 'portionName'), 'portionCount counts portions of portionName: give portionName with it.')
}
const ingredient = oneWay(z.strictObject(which))

const recipeRules =
  'Its nutrients per 100 g are worked out from the ingredients: their sum ÷ cookedWeight (without one, ÷ the sum of the ingredient amounts; ml count as g) × 100, and again whenever an ingredient changes; they can’t be typed in. With servings it has one portion "Portion" (its weight ÷ servings), so a serving is logged with log_food { portionName: "Portion", portionCount: 1 }.'
const ingredientRules =
  'Each ingredient: foodId (one of your foods, not a recipe) or refId (from search_foods), and amount in that food’s unit (g or ml), or portionName (+ portionCount) of one of its portions.'
const snapshotRule = 'Logged diary entries keep their snapshot of the nutrients: they don’t change.'

export const tools: Tool[] = [
  tool({
    name: 'whoami',
    description: 'Who the token signs in as: the person (id, username, display name, role).',
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: (_input, api) => api.get('/api/me'),
  }),
  tool({
    name: 'search_foods',
    description:
      'Searches the foods by name or brand (every word; at least 2 letters). Answers three groups, best first: yours (your foods, copies and recipes, most logged first: use their foodId), generic (BLS in Germany, USDA in English-speaking countries) and products (Open Food Facts, sold in the food country): for these use their id as refId. ' +
      'Each with its unit and its nutrients per 100 g or 100 ml of it. Archived foods are not found.',
    inputSchema: z.strictObject({
      query: z.string().describe('Words of the name or brand.'),
      limit: z.number().int().optional().describe('At most this many per group (1 to 50, default 20).'),
    }),
    annotations: reads,
    run: ({ query, limit }, api) => api.get('/api/foods/search', { q: query, limit }),
  }),
  tool({
    name: 'get_food',
    description:
      `One of your foods by its foodId: name, brand, unit, nutrients (${per100}), portions, barcodes, kind (own, copy of a reference food, recipe), favourite, archived, uses (diary entries) and usedIn (recipes and combos). ` +
      'A recipe’s ingredients: get_recipe.',
    inputSchema: z.strictObject({ id: id('The food’s foodId.') }),
    annotations: reads,
    run: ({ id }, api) => api.get(`/api/your-foods/${id}`),
  }),
  tool({
    name: 'update_food',
    description:
      'Changes one of your foods (own, or a copy of a reference food: your correction, which imports never touch). Only the fields given change; of the nutrients only those given. portions and barcodes replace the lists. ' +
      `Every recipe with the food as an ingredient is worked out again. ${snapshotRule} archived: false restores an archived food. ` +
      'A recipe’s nutrients come from its ingredients: change those with update_recipe.',
    inputSchema: z.strictObject({
      id: id('The food’s foodId.'),
      name: z.string().optional(),
      brand: z.string().nullable().optional().describe('null: none.'),
      unit: unit.optional(),
      nutrients: changedNutrients.optional(),
      portions: portions.optional(),
      barcodes: barcodes.optional(),
      favourite: z.boolean().optional(),
      archived: z.boolean().optional(),
    }),
    annotations: changes,
    async run({ id, nutrients, ...fields }, api) {
      const path = `/api/your-foods/${id}`
      if (!nutrients) return api.put(path, fields)
      // The route takes the food's fields, nutrients as a whole: the others as the food has them now.
      const current = (await api.get(path)) as { nutrients: Record<string, number | null> }
      return api.put(path, { ...fields, nutrients: { ...current.nutrients, ...nutrients } })
    },
  }),
  tool({
    name: 'archive_food',
    description:
      'Archives one of your foods or recipes: it leaves the search, but logged diary entries keep it (and their snapshot of the nutrients), and recipes and combos keep working with it. ' +
      'A food never logged and in no recipe or combo is deleted instead. Answers { archived: true } or { deleted: true }. update_food { archived: false } restores an archived one.',
    inputSchema: z.strictObject({ id: id('The food’s foodId.') }),
    annotations: removes,
    run: async ({ id }, api) => (await api.delete(`/api/your-foods/${id}`)) ?? { deleted: true },
  }),
  tool({
    name: 'create_food',
    description:
      'Creates one of your foods, e.g. from a label: name, brand, unit, nutrients per 100 of the unit, portions and barcodes. Answers the food, with its foodId. ' +
      'Several foods together are a recipe (create_recipe), not a food with totals typed in.',
    inputSchema: z.strictObject({
      name: z.string(),
      brand: z.string().optional(),
      unit,
      nutrients: newNutrients,
      portions: portions.optional(),
      barcodes: barcodes.optional(),
      favourite: z.boolean().optional(),
    }),
    annotations: adds,
    run: (input, api) => api.post('/api/your-foods', input),
  }),
  tool({
    name: 'list_recipes',
    description: 'Your recipes, each as get_recipe answers it (nutrients per 100 g, servings, ingredients), most logged first.',
    inputSchema: z.strictObject({
      query: z.string().optional().describe('Only those whose name or brand has every word.'),
      archived: z.boolean().optional().describe('true: the archived ones instead.'),
    }),
    annotations: reads,
    run: ({ query, archived }, api) => api.get('/api/recipes', { q: query, archived: archived ? 1 : undefined }),
  }),
  tool({
    name: 'get_recipe',
    description:
      'One recipe by its foodId: its nutrients per 100 g and portions (as a food), cookedWeight (g; null: the raw weight), servings, rawWeight (the sum of the ingredient amounts), and each ingredient with its food, amount (in that food’s unit) and the nutrients of that amount. ' +
      recipeRules,
    inputSchema: z.strictObject({ id: id('The recipe’s foodId.') }),
    annotations: reads,
    run: ({ id }, api) => api.get(`/api/recipes/${id}`),
  }),
  tool({
    name: 'create_recipe',
    description: `Creates a recipe (a food of yours, measured in g). ${recipeRules} ${ingredientRules} Answers the recipe as get_recipe does.`,
    inputSchema: z.strictObject({
      name: z.string(),
      servings: z.number().optional().describe('How many portions it makes.'),
      cookedWeight: z.number().optional().describe('Its weight when done, in g (else the sum of the ingredient amounts).'),
      favourite: z.boolean().optional(),
      ingredients: z.array(ingredient).describe('At least one.'),
    }),
    annotations: adds,
    run: (input, api) => api.post('/api/recipes', input),
  }),
  tool({
    name: 'update_recipe',
    description: `Changes a recipe: only the fields given change; ingredients replaces the whole list. ${ingredientRules} ${recipeRules} ${snapshotRule}`,
    inputSchema: z.strictObject({
      id: id('The recipe’s foodId.'),
      name: z.string().optional(),
      servings: z.number().nullable().optional().describe('How many portions it makes; null: none.'),
      cookedWeight: z.number().nullable().optional().describe('Its weight when done, in g; null: the sum of the ingredient amounts.'),
      favourite: z.boolean().optional(),
      ingredients: z.array(ingredient).optional().describe('The whole list, at least one.'),
    }),
    annotations: changes,
    run: ({ id, ...fields }, api) => api.put(`/api/recipes/${id}`, fields),
  }),
  tool({
    name: 'get_day',
    description:
      'A day’s food diary: its meals (breakfast, lunch, dinner, snacks) with their entries (id, name, amount and unit or portionName + portionCount, the snapshot of the nutrients) and totals, the day’s totals, and whether it is marked complete. Unknown nutrients count as 0 in the totals.',
    inputSchema: z.strictObject({ date }),
    annotations: reads,
    run: ({ date }, api) => api.get(`/api/days/${encodeURIComponent(date)}/diary`),
  }),
  tool({
    name: 'log_food',
    description:
      'Logs a food or recipe into a meal of a day: which (foodId, or refId of a generic or product food, which is copied into your foods the first time; later logs use the copy) and how much (amount in its unit, or portionName + portionCount). ' +
      'The entry keeps a snapshot of the nutrients of that amount: changing the food later doesn’t change it. Answers the entry.',
    inputSchema: oneWay(z.strictObject({ date, meal, ...which })),
    annotations: adds,
    run: ({ date, ...entry }, api) => api.post(`/api/days/${encodeURIComponent(date)}/diary`, entry),
  }),
  tool({
    name: 'update_entry',
    description:
      'Changes a diary entry (its id from get_day): its meal, and how much (amount in its unit, or portionName + portionCount). A new amount scales the entry’s own snapshot of the nutrients, so a food changed since doesn’t change it. Answers the entry.',
    inputSchema: oneWay(
      z.strictObject({
        id: id('The entry’s id.'),
        meal: meal.optional(),
        amount: which.amount,
        portionName: z.string().optional().describe('One of the food’s portions (or the one the entry was logged with), instead of amount.'),
        portionCount: which.portionCount,
      }),
    ),
    annotations: changes,
    run: ({ id, ...change }, api) => api.put(`/api/diary/${id}`, change),
  }),
  tool({
    name: 'delete_entry',
    description: 'Deletes a diary entry (its id from get_day). Answers { deleted: true }.',
    inputSchema: z.strictObject({ id: id('The entry’s id.') }),
    annotations: removes,
    run: async ({ id }, api) => {
      await api.delete(`/api/diary/${id}`)
      return { deleted: true }
    },
  }),
]
