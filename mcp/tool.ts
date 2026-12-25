// What the MCP adapter's tools are made of (tools.ts, setup-tools.ts): a tool's shape, its annotations, its own refusal
// and the ids and dates it takes.
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js'
import * as z from 'zod'
import { isDate } from '../shared/dates.ts'
import { equipment } from '../shared/training/starter/equipment.ts'
import type { Api } from './api.ts'

export type Tool = {
  name: string
  description: string
  inputSchema: z.ZodObject
  /** readOnlyHint: a reading tool, the only ones a read token gets (adapter.ts). */
  annotations: ToolAnnotations
  run(input: Record<string, unknown>, api: Api): Promise<unknown>
}

export function tool<S extends z.ZodObject>(
  definition: Omit<Tool, 'inputSchema' | 'run'> & { inputSchema: S; run(input: z.infer<S>, api: Api): Promise<unknown> },
): Tool {
  return { ...definition, run: (input, api) => definition.run(input as z.infer<S>, api) }
}

/** A tool's own refusal, before it sends the change: what was named isn't there (an entry not in the plan named). */
export class Refusal extends Error {}

// The annotations: all of them reach only the person's own server. A tool that changes something says whether it
// takes something away (MCP's default is that it may) and whether calling it again with the same input changes no more.
export const reads: ToolAnnotations = { readOnlyHint: true, openWorldHint: false }
export const adds: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
export const changes: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
export const removes: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
/** A change that replaces what was there (a set's details, a food's portions, a recipe's ingredients): destructive, as MCP means it. */
export const overwrites: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }

/** An id in a path: a positive whole number (a food's foodId, a recipe's, an entry's). */
export const id = (what: string) => z.number().int().positive().describe(what)
export const date = z.string().refine(isDate, 'A date is a real day, YYYY-MM-DD.').describe('The day, YYYY-MM-DD, in the server’s time zone.')
export const exerciseId = id('The exercise’s id (list_exercises).')

/** Equipment as the app knows it, by its ids. */
export const equipmentList = z.array(z.enum(equipment))
