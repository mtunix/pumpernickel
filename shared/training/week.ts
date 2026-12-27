// The Training week's counting, used by the server (GET /api/weeks/:date) and the client's offline overlay
// (client/offline/writes.ts), so sets and skips waiting to be sent count as they will once the server has them.

/**
 * An exercise on a day of the week: the sets each of its required plan entries asks for (the lower end of "5–6"; none
 * for optional entries and days before `from`, which are over), the sets done and whether it is skipped. insteadOf: the
 * exercise skipped that day whose sets still to do it takes over (a swap, instead.ts); planned twice, its first entry's.
 */
export type WeekDay = { date: string; exerciseId: number; planned: number[]; setsDone: number; skipped: boolean; insteadOf?: number }

/** What a set counts for a group that only helps (the person's setting secondary_sets): as for a primary one, or half. */
export const secondarySets = ['full', 'half'] as const
export type SecondarySets = (typeof secondarySets)[number]
export const isSecondarySets = (value: unknown): value is SecondarySets => (secondarySets as readonly unknown[]).includes(value)

/** The muscle groups an exercise trains, and those of them that only help (missing from before there were any: none). */
export type TrainedGroups = { groupIds: readonly number[]; secondaryGroupIds?: readonly number[] }

/** What one set of an exercise counts for a muscle group: the one rule of every count of sets per group. */
export function shareOf(exercise: TrainedGroups, groupId: number, counting: SecondarySets = 'full'): 0 | 0.5 | 1 {
  if (!exercise.groupIds.includes(groupId)) return 0
  return counting === 'half' && exercise.secondaryGroupIds?.includes(groupId) ? 0.5 : 1
}

/**
 * What a week is counted from: each exercise's muscle groups (one without any is left out), how secondary ones count
 * (missing in a week saved on the phone before: fully) and its days.
 */
export type WeekSources = { exercises: ({ id: number } & TrainedGroups)[]; counting?: SecondarySets; days: WeekDay[] }

/** A muscle group's week: sets done, and those of required, not skipped plan entries not done yet. */
export type GroupWeek = { id: number; name: string; setsDone: number; setsPlanned: number }

/** The sets a day asks for: its own plan entries', none when skipped; swapped in, those the skipped one had still to do. */
function askedOn(day: WeekDay, days: readonly WeekDay[]) {
  const instead = day.insteadOf !== undefined && days.find((other) => other.date === day.date && other.exerciseId === day.insteadOf && other.skipped)
  if (instead) return instead.planned.slice(0, 1).map((sets) => Math.max(0, sets - instead.setsDone))
  return day.skipped ? [] : day.planned
}

/** The week per muscle group, in the groups' order. Each set counts for every group of its exercise (shareOf). */
export function weekTotals(groups: readonly { id: number; name: string }[], { exercises, counting, days }: WeekSources): GroupWeek[] {
  return groups.map(({ id, name }) => {
    const shares = new Map(exercises.map((exercise) => [exercise.id, shareOf(exercise, id, counting)]))
    let setsDone = 0
    let setsPlanned = 0
    for (const day of days) {
      const share = shares.get(day.exerciseId)
      if (!share) continue
      setsDone += share * day.setsDone
      for (const planned of askedOn(day, days)) setsPlanned += share * Math.max(0, planned - day.setsDone)
    }
    return { id, name, setsDone, setsPlanned }
  })
}
