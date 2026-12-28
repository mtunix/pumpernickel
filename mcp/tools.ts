// The MCP adapter's tools: food-tools.ts (foods, recipes, the diary), training-tools.ts (training, plans, holidays),
// setup-tools.ts (what training is set up with) and skill-tools.ts (the skills); what a tool is made of is in tool.ts. Each wraps one route of the API that
// a token reaches (server/auth/api-tokens.ts tokenRoutes), with an input schema read off the route's own checks and a
// description of the app's rules the model needs (docs/reference/).
// The schemas check the shape (names, types, a real date (shared/dates.ts isDate), the meal keys) and refuse a field the
// route doesn't know, and what a route would take as something other than asked, so nothing is sent for a call that
// couldn't mean what it says; what the values may be (a name not empty, an amount over 0, a weekday 1 to 7, …) the server
// checks and answers with its message, which the tool shows (one definition of each rule).
// A tool that changes a whole thing the route takes whole (a food's nutrients, a plan entry, a holiday) reads it first and
// sends it with only the fields given changed; one that names something not there (an entry not in the plan named) is a
// Refusal, nothing sent. Every change but an adding one (log_food, create_food, create_recipe, create_gym,
// add_plan_entry, create_exercise and copy_exercise: the same name again is refused, as taken) is safe to repeat: it sets
// what it says, so the same call again changes no more (create_holiday again is refused: it would overlap the first).
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import * as z from 'zod'
import { ApiError, type Api } from './api.ts'
import { foodTools } from './food-tools.ts'
import { setupTools } from './setup-tools.ts'
import { skillTools } from './skill-tools.ts'
import { reads, Refusal, type Tool, tool } from './tool.ts'
import { trainingTools } from './training-tools.ts'

/**
 * What a tool answers: the server's JSON as text, or a refusal as a tool error: the server's (ApiError: status and
 * message) or the tool's (Refusal).
 */
export async function callTool(tool: Tool, input: Record<string, unknown>, api: Api): Promise<CallToolResult> {
  try {
    return { content: [{ type: 'text', text: JSON.stringify(await tool.run(input, api)) }] }
  } catch (error) {
    if (error instanceof ApiError || error instanceof Refusal) return { content: [{ type: 'text', text: error.message }], isError: true }
    throw error
  }
}

export const tools: Tool[] = [
  tool({
    name: 'whoami',
    description: 'Who the token signs in as: the person (id, username, display name, role).',
    inputSchema: z.strictObject({}),
    annotations: reads,
    run: (_input, api) => api.get('/api/me'),
  }),
  ...foodTools,
  ...trainingTools,
  ...setupTools,
  ...skillTools,
]
