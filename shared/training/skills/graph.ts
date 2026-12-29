// The way through a skill (skills.ts): a step can be reached from one of several, and lead to several. Exercises go by
// their library id; one that is no step of the skill asked has nothing before or after it. And the way from skill to
// skill, the tree: worked out from the needs, never said a second time.
import { skills, type Skill, type SkillGroup, type SkillStep } from './skills.ts'

const byId = new Map(skills.map((skill) => [skill.id, skill]))
const byExercise = new Map<string, { skill: Skill; step: SkillStep }>(
  skills.flatMap((skill) => skill.steps.map((step) => [step.exercise, { skill, step }] as const)),
)

/** The skill with this id; undefined for one this version doesn't know. */
export const skillOf = (id: string) => byId.get(id)

/** The step a library exercise is, and of which skill (of one at most); undefined for one that is none. */
export const stepOf = (exercise: string) => byExercise.get(exercise)

/** The skill whose goal a library exercise is; undefined for one that is none, or only a step on the way. */
export function skillOfGoal(exercise: string) {
  const skill = stepOf(exercise)?.skill
  return skill?.goal === exercise ? skill : undefined
}

/** The steps right before one: any of them is enough to come to it. None for the first. */
export function previousOf({ steps }: Skill, exercise: string): string[] {
  const at = steps.findIndex((step) => step.exercise === exercise)
  return steps[at]?.after ?? steps.slice(Math.max(0, at - 1), Math.max(0, at)).map((step) => step.exercise)
}

/** The steps right after one, to choose from; none for the goal. */
export const nextOf = (skill: Skill, exercise: string): string[] =>
  skill.steps.map((step) => step.exercise).filter((id) => previousOf(skill, id).includes(exercise))

/** Every step on a way on from this one, up to the goal, in the skill's order. */
export function laterThan(skill: Skill, exercise: string): string[] {
  const later = new Set(nextOf(skill, exercise).flatMap((id) => [id, ...laterThan(skill, id)]))
  return skill.steps.map((step) => step.exercise).filter((id) => later.has(id))
}

/** How far along a step is, from 1: one more than the highest it comes after, so two to choose from are level. */
export const levelOf = (skill: Skill, exercise: string): number => 1 + Math.max(0, ...previousOf(skill, exercise).map((id) => levelOf(skill, id)))

/** The levels of a skill: its goal's. */
export const levelsOf = (skill: Skill) => levelOf(skill, skill.goal)

/** The skills one builds on: those whose goal it needs, for itself or for one of its steps, in that order. all: those there are. */
export function buildsOn({ needs, steps }: Skill, all: readonly Skill[] = skills): Skill[] {
  const needed = [...needs, ...steps.flatMap((step) => step.needs ?? [])]
  return [...new Set(needed.flatMap(({ exercise }) => all.filter(({ goal }) => goal === exercise)))]
}

/** The skills that build on one: what its goal opens. */
export const opens = (skill: Skill, all: readonly Skill[] = skills) => all.filter((other) => buildsOn(other, all).includes(skill))

/** A skill in the tree, with those that stand under it. */
export type SkillBranch = { skill: Skill; branches: SkillBranch[] }

/** The skills of a group as a tree: each stands under the first of its own group it builds on, else at the top. */
export function treeOf(group: SkillGroup, all: readonly Skill[] = skills): SkillBranch[] {
  const ofGroup = all.filter((skill) => skill.group === group)
  const above = new Map(ofGroup.map((skill) => [skill, buildsOn(skill, ofGroup)[0]]))
  const under = (parent?: Skill): SkillBranch[] => ofGroup.filter((skill) => above.get(skill) === parent).map((skill) => ({ skill, branches: under(skill) }))
  return under()
}
