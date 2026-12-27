// Changing an exercise of yours, and making a library exercise one of yours: added, or restored when you archived it. All
// need a connection.
import { useState } from 'react'
import type { LocalStarterExercise } from '../../../shared/training/starter/localized.ts'
import { api } from '../../common/api.ts'
import { yoursOf } from './library.ts'
import type { Exercise } from '../types.ts'

/**
 * Sends a change of an exercise, with the fields the server always needs (name, groups, measure, archived). What is left
 * out stays as the server has it: a change made from an older list (saved on the phone, changed elsewhere since) takes
 * back nothing beyond these. Fields that make sense only together (what a set logs, the muscle groups) are given together.
 */
export const changeExercise = ({ id, name, groupIds, measure, archived }: Exercise, change: Partial<Exercise>) =>
  api.put<Exercise>(`/api/exercises/${id}`, { name, groupIds, measure, archived, ...change })

/** Adds a library exercise to yours and answers it as the server has it. */
export async function addFromLibrary({ libraryId, name }: { libraryId?: string; name: string }): Promise<Exercise> {
  await api.post('/api/setup/starter', { exercises: [libraryId] })
  const now = await api.get<Exercise[]>('/api/exercises')
  return (now.find((exercise) => exercise.libraryId === libraryId) ?? now.find((exercise) => exercise.name === name))!
}

/** Takes an exercise out of the archive. */
export const restoreExercise = (exercise: Exercise) => changeExercise(exercise, { archived: false })

/** Adds and restores with a tap: shown as yours at once (isNew), no longer when it is refused, with the reason in error. */
export function useMakeYours(have: Exercise[], onAdded: () => void) {
  const [made, setMade] = useState<string[]>([]) // (library ids) before the list of yours has reloaded
  const [error, setError] = useState('')

  async function make(id: string, request: () => Promise<unknown>) {
    setMade((ids) => [...ids, id])
    try {
      await request()
      setError('')
      onAdded()
    } catch (e) {
      setMade((ids) => ids.filter((other) => other !== id))
      setError((e as Error).message)
    }
  }

  return {
    error,
    /** Of a library exercise: the one of yours, whether it is in use, whether that was just made so here, and what makes it so. */
    of(exercise: LocalStarterExercise) {
      const yours = yoursOf(have, exercise)
      return {
        yours,
        justMade: made.includes(exercise.id),
        inUse: made.includes(exercise.id) || (!!yours && !yours.archived),
        make: () => make(exercise.id, () => (yours ? restoreExercise(yours) : api.post('/api/setup/starter', { exercises: [exercise.id] }))),
      }
    },
  }
}
