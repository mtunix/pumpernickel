// The plan's sets per muscle group and week (the lower end of required entries; optional ones apart), against the
// 8–12 zone, and for groups below it which of your exercises could fill the gap without pushing others above it.
import { setRange } from '../../../shared/training/rules.ts'
import { type SecondarySets, shareOf } from '../../../shared/training/week.ts'
import { getLocale } from '../../i18n/index.ts'
import { weeklyZone } from '../sets.ts'
import type { Exercise, Group, PlanEntry } from '../types.ts'

export type GroupVolume = Group & {
  planned: number // sets of required entries (lower end of "5–6"), as much of each as counts (shareOf), like the rest
  optional: number // sets of optional entries
  from: { exerciseId: number; sets: number }[] // where the planned sets come from, most first
}

export type Candidate = {
  exercise: Exercise
  helps: boolean // it is done for other groups, this one only helps (secondary)
  planned: boolean // already somewhere in the plan
  over: string[] // groups it also trains that are already above the zone
  sets: number // to add of it to reach the zone's bottom, at most 4 at once
}

export function planVolume(plan: PlanEntry[], exercises: Exercise[], groups: Group[], counting?: SecondarySets): GroupVolume[] {
  return groups.map((group) => {
    const from = new Map<number, number>()
    let planned = 0
    let optional = 0
    for (const entry of plan) {
      const exercise = exercises.find((e) => e.id === entry.exerciseId)
      const share = exercise ? shareOf(exercise, group.id, counting) : 0
      if (!share) continue
      const sets = share * setRange(entry.sets).min
      if (entry.optional) optional += sets
      else {
        planned += sets
        from.set(entry.exerciseId, (from.get(entry.exerciseId) ?? 0) + sets)
      }
    }
    const list = [...from].map(([exerciseId, sets]) => ({ exerciseId, sets })).sort((a, b) => b.sets - a.sets)
    return { ...group, planned, optional, from: list }
  })
}

/**
 * Exercises that train a group below the zone, best first: those done for it before those it only helps in, then those
 * that push no other group above the zone, then ones not planned yet (something new), then fewer other groups. The sets
 * are whole ones and count as planVolume's do (1.5 missing: 2, or 3 of one that counts half).
 */
export function candidatesFor(group: GroupVolume, volume: GroupVolume[], exercises: Exercise[], plan: PlanEntry[], counting?: SecondarySets): Candidate[] {
  const missing = weeklyZone.min - group.planned
  const above = new Set(volume.filter((g) => g.planned > weeklyZone.max).map((g) => g.id))
  return exercises
    .filter((exercise) => !exercise.archived && exercise.groupIds.includes(group.id))
    .map((exercise) => ({
      exercise,
      helps: !!exercise.secondaryGroupIds?.includes(group.id),
      planned: plan.some((entry) => entry.exerciseId === exercise.id && !entry.optional),
      over: volume.filter((g) => above.has(g.id) && exercise.groupIds.includes(g.id)).map((g) => g.name),
      sets: Math.min(4, Math.max(1, Math.ceil(missing / (shareOf(exercise, group.id, counting) || 1)))),
    }))
    .sort(
      (a, b) =>
        Number(a.helps) - Number(b.helps) ||
        a.over.length - b.over.length ||
        Number(a.planned) - Number(b.planned) ||
        a.exercise.groupIds.length - b.exercise.groupIds.length ||
        a.exercise.name.localeCompare(b.exercise.name, getLocale()),
    )
}
