// The Training week's counting, used by the server (GET /api/weeks/:date) and the client's offline overlay
// (client/offline/writes.ts), so sets and skips waiting to be sent count as they will once the server has them.

/**
 * An exercise on a day of the week: the sets each of its required plan entries asks for (the lower end of "5–6"; none
 * for optional entries and days before `from`, which are over), the sets done and whether it is skipped.
 */
export type WeekDay = { date: string; exerciseId: number; planned: number[]; setsDone: number; skipped: boolean }

/** What a week is counted from: each exercise's muscle groups (one without any is left out) and its days. */
export type WeekSources = { exercises: { id: number; groupIds: number[] }[]; days: WeekDay[] }

/** A muscle group's week: sets done, and those of required, not skipped plan entries not done yet. */
export type GroupWeek = { id: number; name: string; setsDone: number; setsPlanned: number }

/** The week per muscle group, in the groups' order. Each set counts fully for every group of its exercise. */
export function weekTotals(groups: readonly { id: number; name: string }[], { exercises, days }: WeekSources): GroupWeek[] {
  return groups.map(({ id, name }) => {
    const training = new Set(exercises.filter((exercise) => exercise.groupIds.includes(id)).map((exercise) => exercise.id))
    let setsDone = 0
    let setsPlanned = 0
    for (const day of days) {
      if (!training.has(day.exerciseId)) continue
      setsDone += day.setsDone
      if (!day.skipped) for (const planned of day.planned) setsPlanned += Math.max(0, planned - day.setsDone)
    }
    return { id, name, setsDone, setsPlanned }
  })
}
