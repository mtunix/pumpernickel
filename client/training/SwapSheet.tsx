// Picking an exercise to do instead of another: for one day (TrainingPage.tsx) or in a holiday's week (plan/).
import { useMemo, useRef, useState } from 'react'
import { CircleAlert, Library } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { families } from '../../shared/training/library/families.ts'
import { type Equipment, equipment } from '../../shared/training/starter/equipment.ts'
import { neededBy } from '../../shared/training/starter/exercises.ts'
import { localStarter } from '../../shared/training/starter/localized.ts'
import { type Swap, swapsFor } from '../../shared/training/swaps.ts'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import { EquipmentChips, useEquipmentText } from './EquipmentChips.tsx'
import { libraryExercise } from './exercises/library.ts'
import type { Exercise, Group } from './types.ts'

/** What a swap is picked from: each list the same one as long as it says the same, as the choice is worked out anew with a new one. */
export type SwapChoices = {
  exercises: Exercise[] // all of yours, archived ones too
  groups: Group[]
  have: Equipment[] | null // what is there; null: everything
  onDay: number[] // the day's exercises (ids)
}

/** What can stand in for an exercise with what is there, the best first. */
export const swapsOf = (exercise: Exercise, { exercises, groups, have, onDay }: SwapChoices) =>
  swapsFor(exercise, { own: exercises, groups, library: localStarter().exercises, have, onDay, families })

/**
 * Makes the exercise picked one of yours: one of the library is added first, which needs a connection. Answers it as the
 * server has it.
 */
async function addedToYours(swap: Swap, exercises: Exercise[]): Promise<Exercise> {
  const yours = exercises.find(({ id }) => id === swap.id)
  if (yours) return yours
  await api.post('/api/setup/starter', { exercises: [swap.libraryId] })
  const now = await api.get<Exercise[]>('/api/exercises')
  return (now.find(({ libraryId }) => libraryId === swap.libraryId) ?? now.find(({ name }) => name === swap.name))!
}

/** How many are listed at first. */
const few = 6

/**
 * What the exercise needs, to untick what is missing, and what can be done instead with the rest and everything else
 * that is there. One tap swaps it: onPick gets one of yours, added from the library first if it wasn't, and the sheet
 * closes; a refused addition keeps it open and says why.
 */
export function SwapSheet(
  props: SwapChoices & {
    exercise: Exercise | undefined // undefined: closed
    text: string
    clearsReps?: boolean // the pick loses the planned reps when it counts something else (reps, seconds): said beside it
    onPick: (exercise: Exercise) => void
    onClose: () => void
    focusAfter?: () => void // after a pick, when the button that opened the sheet goes with it
  },
) {
  const last = useRef(props.exercise) // still shown while the sheet closes
  if (props.exercise) last.current = props.exercise
  const picked = useRef(false)
  if (props.exercise) picked.current = false
  return (
    <Sheet open={!!props.exercise} onOpenChange={(open) => !open && props.onClose()}>
      <SheetContent
        side="center"
        className="mx-auto max-h-[80dvh] max-w-xl gap-0 overflow-hidden"
        onOpenAutoFocus={focusSheet}
        onCloseAutoFocus={(event) => {
          if (!picked.current || !props.focusAfter) return
          event.preventDefault()
          props.focusAfter()
        }}
      >
        {last.current && (
          <SwapList
            {...props}
            exercise={last.current}
            onPick={(exercise) => {
              picked.current = true
              props.onPick(exercise)
              props.onClose()
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

function SwapList(props: SwapChoices & { exercise: Exercise; text: string; clearsReps?: boolean; onPick: (exercise: Exercise) => void }) {
  const { exercise, exercises, groups, have, onDay } = props
  const all = useT()
  const t = all.training.swap
  const equipmentText = useEquipmentText()
  const needs = neededBy(exercise)
  // Of what it needs, what is there: at first as the kit says.
  const [there, setThere] = useState(() => (needs ?? []).filter((one) => !have || have.includes(one)))
  const [shown, setShown] = useState(few)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const swaps = useMemo(() => {
    const kit = equipment.filter((one) => (needs?.includes(one) ? there.includes(one) : !have || have.includes(one)))
    return swapsOf(exercise, { exercises, groups, have: kit, onDay })
  }, [exercise, exercises, groups, have, onDay, needs, there])

  /** What a swap's set counts, when that isn't what the exercise's does. */
  function otherMeasure({ id, libraryId }: Swap) {
    const other = id === undefined ? libraryExercise(libraryId) : exercises.find((one) => one.id === id)
    const measure = other?.measure ?? 'reps'
    return measure === exercise.measure ? undefined : measure
  }

  async function pick(swap: Swap) {
    if (adding) return
    setAdding(true)
    try {
      props.onPick(await addedToYours(swap, exercises))
    } catch (e) {
      setError((e as Error).message)
      setAdding(false)
    }
  }

  return (
    <>
      <div className="flex flex-col gap-2 border-b px-4 pt-4 pb-3">
        <SheetTitle className="pr-8">{t.title(exercise.name)}</SheetTitle>
        <SheetDescription className="text-[13px]">{props.text}</SheetDescription>
        {!!needs?.length && (
          <>
            <p className="text-[13px] text-muted-foreground">{t.untick}</p>
            <EquipmentChips label={all.exercises.equipment.needsOf(exercise.name)} of={needs} list={there} onChange={setThere} />
          </>
        )}
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {swaps.length > 0 ? (
          <ul aria-label={t.instead} className="divide-y">
            {swaps.slice(0, shown).map((swap) => {
              const counts = props.clearsReps && otherMeasure(swap)
              return (
                <li key={swap.id ?? swap.libraryId}>
                  <button
                    type="button"
                    className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted"
                    onClick={() => void pick(swap)}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span>{swap.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {swap.needs?.length ? equipmentText(swap.needs) : swap.needs ? t.noEquipment : t.notSaid}
                      </span>
                      {counts && <span className="text-xs text-muted-foreground">{t.clearsReps(counts === 'seconds')}</span>}
                    </span>
                    {swap.id === undefined && <Library role="img" aria-label={t.fromLibrary} className="size-4 shrink-0 text-muted-foreground" />}
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="px-4 py-6 text-center text-muted-foreground">{t.none}</p>
        )}
        {swaps.length > shown && (
          <Button variant="ghost" className="h-11 w-full rounded-none border-t" onClick={() => setShown((n) => n + 2 * few)}>
            {t.more}
          </Button>
        )}
        {swaps.slice(0, shown).some((swap) => swap.id === undefined) && (
          <p className="flex items-center gap-1.5 border-t px-4 py-2 text-xs text-muted-foreground">
            <Library className="size-3.5 shrink-0" aria-hidden /> {t.libraryNote}
          </p>
        )}
      </div>
    </>
  )
}
