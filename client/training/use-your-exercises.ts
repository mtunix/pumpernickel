import { useEffect, useState } from 'react'
import { usePageData } from '../common/page-data.ts'
import { changeExercise } from './exercises/yours.ts'
import { changeRest, getRest } from './rest-state.ts'
import type { Exercise, Timer } from './types.ts'

/**
 * Your exercises on the Training screen, archived ones too, and the changes it makes to an exercise itself (they need a
 * connection, like those on More → Exercises). onError: says why one was refused, or with '' that another is on its way.
 */
export function useYourExercises(onError: (message: string) => void) {
  const [exercises, setExercises] = useState<Exercise[]>([])
  const read = usePageData<Exercise[]>('/api/exercises') // offline and never loaded: none to pick
  useEffect(() => {
    if (read.data) setExercises(read.data) // changed here too (a setting, a timer)
  }, [read.data])
  const exerciseOf = (exerciseId: number) => exercises.find((exercise) => exercise.id === exerciseId)

  /** Puts one just added from the library on the list, until it is read again. */
  function add(exercise: Exercise) {
    if (!exerciseOf(exercise.id)) setExercises((list) => [...list, exercise])
  }

  async function save(exerciseId: number, change: Partial<Exercise>) {
    const exercise = exerciseOf(exerciseId)
    if (!exercise) return false
    onError('')
    // Through the exercises' save: no read answered before it then replaces it.
    let saved: Exercise | undefined
    let refusal = ''
    await read.save(
      changeExercise(exercise, change).then(
        (answer) => void (saved = answer),
        (e: Error) => void (refusal = e.message),
      ),
      { reload: false },
    )
    if (!saved) {
      onError(refusal)
      return false
    }
    setExercises((list) => list.map((e) => (e.id === exerciseId ? saved! : e)))
    return true
  }

  /** The rest under way becomes the exercise's own ("Keep 3:00"). */
  async function keepRest(exerciseId: number, restSeconds: number) {
    if (!(await save(exerciseId, { restSeconds }))) return
    const now = getRest()
    if (now?.exerciseId === exerciseId) changeRest(now, { ...now, usual: restSeconds })
  }

  /** The hang timer's settings of an exercise (kept on this screen also when refused). Done once answered: its fields wait for that with the next. */
  async function saveTimer(exerciseId: number, timer: Timer) {
    setExercises((list) => list.map((exercise) => (exercise.id === exerciseId ? { ...exercise, timer } : exercise)))
    const exercise = exerciseOf(exerciseId)
    if (exercise)
      await read.save(
        changeExercise(exercise, { timer }).catch((e: Error) => onError(e.message)),
        { reload: false },
      )
  }

  return {
    exercises,
    exerciseOf,
    // Until it is known what a set of an exercise notes, none is logged: it would be one without its reps.
    loading: exercises.length === 0 && !read.failed,
    reload: read.reload,
    add,
    save,
    keepRest,
    saveTimer,
  }
}
