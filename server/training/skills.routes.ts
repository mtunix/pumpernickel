// The skills' routes (/api/skills): how far one is in each and which ones one follows (skills.ts), and moving to another
// step (skill-step.ts).
import type { Express, Response } from 'express'
import { t } from '../../shared/i18n/index.ts'
import { skillOf } from '../../shared/training/skills/graph.ts'
import type { Skill, SkillStep } from '../../shared/training/skills/skills.ts'
import { requestEm } from '../platform/request-em.ts'
import { moveStep, previewStep, type StepMove } from './skill-step.ts'
import { followSkill, skillAsked, skillsOf } from './skills.ts'
import { libraryEntry } from './starter.ts'

const noSuchSkill = (res: Response) => res.status(404).json({ error: t().training.noSuchSkill })

const isWeekdays = (value: unknown): value is number[] =>
  Array.isArray(value) && value.length > 0 && value.every((day) => Number.isInteger(day) && day >= 1 && day <= 7)

/** The steps a request names by their library ids: to, and from unless it is left out (or null); or why not (400). */
function stepsOf({ steps }: Skill, { to: toId, from: fromId }: Record<string, unknown>): { to: SkillStep; from?: SkillStep } | { problem: string } {
  const stepOf = (id: unknown) => steps.find((step) => step.exercise === id)
  const to = stepOf(toId)
  const from = stepOf(fromId)
  if (!to || (!from && (fromId ?? undefined) !== undefined)) return { problem: 'to and from are steps of the skill, by the ids of their exercises.' }
  return from === to ? { problem: 'to is another step than from.' } : { to, from }
}

/** A move as sent: { to, from }, or { to, weekdays } (null is as good as left out); or why it is none (400). */
function moveOf(skill: Skill, body: Record<string, unknown> = {}): StepMove | { problem: string } {
  const steps = stepsOf(skill, body)
  if ('problem' in steps) return steps
  const { to, from } = steps
  const weekdays = body.weekdays ?? undefined
  if (!from === (weekdays === undefined)) return { problem: 'A move has the step it goes from, or the weekdays to put the new one on.' }
  if (from) return { to, from }
  return isWeekdays(weekdays) ? { to, weekdays } : { problem: 'weekdays is a list of whole numbers from 1 (Monday) to 7, at least one.' }
}

export function registerSkillRoutes(app: Express) {
  // Every skill there is, followed or not.
  app.get('/api/skills', async (_req, res) => {
    res.json(await skillsOf(requestEm()))
  })

  app.get('/api/skills/:id', async (req, res) => {
    const skill = skillOf(req.params.id)
    if (!skill) return noSuchSkill(res)
    res.json(await skillAsked(requestEm(), skill))
  })

  // Followed (PUT) or no longer (DELETE); asked again, nothing changes. Neither the plan nor the log changes with it.
  for (const [method, follow] of [
    ['put', true],
    ['delete', false],
  ] as const)
    app[method]('/api/skills/:id/followed', async (req, res) => {
      const skill = skillOf(req.params.id)
      if (!skill) return noSuchSkill(res)
      await followSkill(requestEm(), skill, follow)
      res.status(204).end()
    })

  // What a move would do now (?to=…&from=…): the same rules as the move itself, and nothing is written.
  app.get('/api/skills/:id/step', async (req, res) => {
    const skill = skillOf(req.params.id)
    if (!skill) return noSuchSkill(res)
    const steps = stepsOf(skill, req.query)
    if ('problem' in steps) return res.status(400).json({ error: steps.problem })
    res.json(await previewStep(requestEm(), steps.to, steps.from))
  })

  // Another step in the plan, up or back: in place of the one it goes from, or on weekdays of its own (skill-step.ts).
  app.post('/api/skills/:id/step', async (req, res) => {
    const skill = skillOf(req.params.id)
    if (!skill) return noSuchSkill(res)
    const move = moveOf(skill, req.body)
    if ('problem' in move) return res.status(400).json({ error: move.problem })
    const moved = await moveStep(requestEm(), skill, move)
    if ('refused' in moved) {
      const [from, to] = [moved.from, moved.to].map((step) => libraryEntry(step.exercise).name)
      return res.status(409).json({ error: t().training.noStepPlanned(from, to) })
    }
    res.json(moved)
  })
}
