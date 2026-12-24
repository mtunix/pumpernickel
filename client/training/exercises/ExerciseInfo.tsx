// What the library knows of an exercise: how it is done, its muscles, its equipment and the next easier and harder
// variation, to add with a tap. Opened from Add from library, and for an exercise of yours linked to the library from
// Exercises and from its card on Training.
import { useRef, useState } from 'react'
import { Check, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { variationsOf } from '../../../shared/training/library/families.ts'
import { api } from '../../common/api.ts'
import { useT } from '../../i18n/index.ts'
import { useHowTo } from './how-to.ts'
import { isNamedAsLibrary, libraryExercise, sameName, yoursOf } from './library.ts'
import type { Exercise } from '../types.ts'

type Info = {
  libraryId: string // of an exercise this version knows
  name?: string // what the person calls theirs; else the library's name
  have: Exercise[] // your exercises, archived ones too
  onAdded: () => void // a variation was added to them
}

/** A sheet over the page or over Add from library, which stay as they are underneath, with what is typed in them. */
export function ExerciseInfo({ open, onOpenChange, ...info }: Info & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const opener = useRef<Element | null>(null) // what gets the focus back
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="center"
        className="mx-auto max-h-[80dvh] max-w-xl gap-0 overflow-hidden outline-none"
        onOpenAutoFocus={(event) => {
          opener.current = document.activeElement
          focusSheet(event)
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true })
        }}
      >
        <InfoContent {...info} />
      </SheetContent>
    </Sheet>
  )
}

/** What is in the sheet: only there while it is open. */
function InfoContent({ libraryId, name, have, onAdded }: Info) {
  const all = useT()
  const t = all.exercises.info
  const exercise = libraryExercise(libraryId)!
  const facts = [
    [t.primary, exercise.primary.join(', ')],
    [t.secondary, exercise.secondary.join(', ')],
    [t.needs, exercise.needs.map((id) => t.equipment[id]).join(', ') || t.noEquipment],
    [t.counted, exercise.perSide && all.setup.library.perSide],
  ].filter(([, value]) => value)
  return (
    <>
      <div className="border-b px-4 pt-4 pb-3 pr-12">
        <SheetTitle>{name ?? exercise.name}</SheetTitle>
        {name && !isNamedAsLibrary(libraryId, name) && <p className="text-xs text-muted-foreground">{all.exercises.library.in(exercise.name)}</p>}
        <SheetDescription className="sr-only">{t.description}</SheetDescription>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <HowToText libraryId={libraryId} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          {facts.map(([label, value]) => (
            <div key={label as string} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <Variations libraryId={libraryId} have={have} onAdded={onAdded} />
      </div>
    </>
  )
}

/** The how-to, once its texts are loaded; when they can't be (offline and never cached), that and a way to ask again. */
function HowToText({ libraryId }: { libraryId: string }) {
  const all = useT()
  const { texts, retry } = useHowTo()
  if (texts === null)
    return (
      <div role="status" className="flex flex-col items-start gap-2 text-muted-foreground">
        <p>{all.exercises.info.notLoaded}</p>
        <Button variant="outline" size="sm" onClick={retry}>
          <RotateCcw /> {all.common.retry}
        </Button>
      </div>
    )
  return (
    <p className="min-h-24 text-[15px] leading-relaxed">{texts ? texts[libraryId] : <span className="text-muted-foreground">{all.common.loading}</span>}</p>
  )
}

/** The next easier and harder one of its family (families.ts): the one of yours if you have it, else a button to add it. */
function Variations({ libraryId, have, onAdded }: Info) {
  const all = useT()
  const t = all.exercises.info
  const [added, setAdded] = useState<string[]>([]) // (ids) before the list of yours has reloaded
  const [error, setError] = useState('')
  const { easier, harder } = variationsOf(libraryId)
  const variations = [
    { label: t.easier, exercise: libraryExercise(easier) },
    { label: t.harder, exercise: libraryExercise(harder) },
  ]

  async function add(id: string) {
    setAdded((ids) => [...ids, id])
    try {
      await api.post('/api/setup/starter', { exercises: [id] })
      setError('')
      onAdded()
    } catch (e) {
      setAdded((ids) => ids.filter((other) => other !== id))
      setError((e as Error).message)
    }
  }

  if (!easier && !harder) return null
  return (
    <div>
      <ul aria-label={t.variations} className="divide-y rounded-lg border">
        {variations.map(({ label, exercise }) => {
          if (!exercise) return null
          const { id, name } = exercise
          const yours = yoursOf(have, exercise)
          return (
            <li key={id} className="flex min-h-12 items-center gap-3 px-3 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-xs text-muted-foreground">{label}</span>
                <span>{name}</span>
                {yours && (
                  <span className="text-xs text-muted-foreground">
                    {sameName(yours.name, name) ? t.yours(yours.archived) : all.setup.library.yours(yours.name, yours.archived)}
                  </span>
                )}
              </span>
              {yours ? (
                <Check className="size-5 shrink-0 text-success" aria-hidden />
              ) : added.includes(id) ? (
                <Check className="size-5 shrink-0 text-success" role="img" aria-label={t.yours(false)} />
              ) : (
                <Button variant="outline" aria-label={all.setup.library.add(name)} onClick={() => add(id)}>
                  <Plus /> {all.common.add}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
