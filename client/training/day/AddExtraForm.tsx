// Adding an exercise for one day only on the Training screen (TrainingPage.tsx): the last line of the day's list
// and its sheet.
import { useRef, useState } from 'react'
import { Library, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { focusAfter } from '../../common/focus.ts'
import { useT } from '../../i18n/index.ts'
import type { Exercise } from '../types.ts'

/**
 * The last line of the day's list. It opens a sheet from the bottom with the exercises not on the day yet; one tap
 * adds one for this day only. (A sheet, not a select: a select's list opens unreliably low on the page.)
 */
export function AddExtraForm(props: {
  exercises: Exercise[]
  onAdd: (exerciseId: number) => void
  onOpenLibrary?: () => void // given while there are no exercises at all: the empty picker offers the library
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const wanted = query.trim().toLocaleLowerCase()
  const shown = props.exercises.filter((exercise) => exercise.name.toLocaleLowerCase().includes(wanted))
  const t = useT().training.extra

  function show(next: boolean) {
    setOpen(next)
    if (!next) setQuery('')
  }

  return (
    <div className={props.className}>
      <button
        ref={opener}
        data-add-extra
        type="button"
        className="flex min-h-11 w-full items-center gap-2.5 px-3.5 text-left text-muted-foreground outline-none focus-visible:underline"
        onClick={() => show(true)}
      >
        <Plus className="size-5 shrink-0 rounded-full border border-dashed p-0.5" aria-hidden="true" />
        {t.add}
      </button>
      <Sheet open={open} onOpenChange={show}>
        <SheetContent
          side="center"
          className="mx-auto max-h-[80dvh] max-w-xl gap-0 overflow-hidden"
          onOpenAutoFocus={(e) => {
            if (!search.current) return focusSheet(e)
            e.preventDefault()
            search.current.focus()
          }}
        >
          <div className="flex flex-col gap-2 border-b px-4 pt-4 pb-3 pr-12">
            <SheetTitle>{t.add}</SheetTitle>
            <SheetDescription className="sr-only">{t.description}</SheetDescription>
            {props.exercises.length > 0 && (
              <Input ref={search} type="search" aria-label={t.find} placeholder={t.find} value={query} onChange={(e) => setQuery(e.target.value)} />
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {shown.length > 0 ? (
              <ul className="divide-y">
                {shown.map((exercise) => (
                  <li key={exercise.id}>
                    <button
                      type="button"
                      className="flex min-h-12 w-full items-center gap-2 px-4 text-left outline-none hover:bg-muted focus-visible:bg-muted"
                      onClick={() => {
                        props.onAdd(exercise.id)
                        show(false)
                      }}
                    >
                      {exercise.name}
                    </button>
                  </li>
                ))}
              </ul>
            ) : props.onOpenLibrary ? (
              <div className="flex flex-col items-center gap-3 px-4 py-6 text-center text-muted-foreground">
                <p>{t.noExercises}</p>
                <Button
                  variant="outline"
                  className="h-11 text-foreground"
                  onClick={() => {
                    focusAfter(
                      () => show(false),
                      () => opener.current, // so the library gives it back to there
                    )
                    props.onOpenLibrary?.()
                  }}
                >
                  <Library /> {t.fromLibrary}
                </Button>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-muted-foreground">{props.exercises.length ? t.noMatch(query) : t.allOnDay}</p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
