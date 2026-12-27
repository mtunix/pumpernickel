// Making a library exercise one of yours: added, or restored when you archived it. Both need a connection.
import { useState } from 'react'
import type { LocalStarterExercise } from '../../../shared/training/starter/localized.ts'
import { api } from '../../common/api.ts'
import { yoursOf } from './library.ts'
import type { Exercise } from '../types.ts'

/** Adds a library exercise to yours and answers it as the server has it. */
export async function addFromLibrary({ libraryId, name }: { libraryId?: string; name: string }): Promise<Exercise> {
  await api.post('/api/setup/starter', { exercises: [libraryId] })
  const now = await api.get<Exercise[]>('/api/exercises')
  return (now.find((exercise) => exercise.libraryId === libraryId) ?? now.find((exercise) => exercise.name === name))!
}

/** Takes an exercise out of the archive (with the fields a change always needs). */
export const restoreExercise = ({ id, name, groupIds, measure }: Exercise) => api.put(`/api/exercises/${id}`, { name, groupIds, measure, archived: false })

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
