// Adding an exercise for one day only on the Training screen (TrainingPage.tsx): the last line of the day's list
// and its sheet.
import { useId, useRef, useState } from 'react'
import { ArchiveRestore, Info, Library, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { focusAfter } from '../../common/focus.ts'
import { useT } from '../../i18n/index.ts'
import { groupsOf } from '../../../shared/training/starter/exercises.ts'
import { localStarter, type LocalStarterExercise } from '../../../shared/training/starter/localized.ts'
import { libraryFinds } from '../../../shared/training/starter/match.ts'
import { ExerciseInfo } from '../exercises/ExerciseInfo.tsx'
import { libraryExercise, yoursOf } from '../exercises/library.ts'
import { addFromLibrary, restoreExercise } from '../exercises/yours.ts'
import type { Exercise } from '../types.ts'

/**
 * The last line of the day's list. It opens a sheet from the bottom with the exercises not on the day yet; one tap
 * adds one for this day only. (A sheet, not a select: a select's list opens unreliably low on the page.) A search also
 * finds what is not in your exercises, below them (NotYours): one tap makes it yours and adds it.
 */
export function AddExtraForm(props: {
  exercises: Exercise[] // those to pick from: not archived, not on the day
  have: Exercise[] // all of yours
  onAdd: (exercise: Exercise) => void
  onReload: () => void // yours changed without one being picked (added in an info)
  onOpenLibrary?: () => void // given while there are no exercises at all: the empty picker offers the library
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [info, setInfo] = useState<{ libraryId: string; open: boolean }>() // here, as adding from it can take NotYours away
  const search = useRef<HTMLInputElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const wanted = query.trim().toLocaleLowerCase()
  const finds = ({ name, libraryId }: Exercise) => {
    const known = libraryExercise(libraryId) // by the library's other names too
    return name.toLocaleLowerCase().includes(wanted) || (!!known && libraryFinds(known, wanted))
  }
  const shown = props.exercises.filter(finds)
  const others: Other[] = !wanted
    ? []
    : [
        ...props.have.filter((exercise) => exercise.archived && finds(exercise)).map((yours) => ({ yours })),
        ...localStarter()
          .exercises.filter((exercise) => libraryFinds(exercise, wanted) && !yoursOf(props.have, exercise))
          .sort((a, b) => Number(!!b.common) - Number(!!a.common))
          .map((library) => ({ library })),
      ]
  const t = useT().training.extra

  function pick(exercise: Exercise) {
    props.onAdd(exercise)
    show(false)
  }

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
            {!props.onOpenLibrary && (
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
                      onClick={() => pick(exercise)}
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
              others.length === 0 && <p className="px-4 py-6 text-center text-muted-foreground">{wanted ? t.noMatch(query) : t.allOnDay}</p>
            )}
            {others.length > 0 && !props.onOpenLibrary && (
              <NotYours key={wanted} others={others} onPick={pick} onInfo={(libraryId) => setInfo({ libraryId, open: true })} />
            )}
            {info && <ExerciseInfo {...info} have={props.have} onAdded={props.onReload} onOpenChange={(open) => setInfo({ ...info, open })} />}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** What a search finds that is not in your exercises: one of the library, or one you archived. */
type Other = { yours: Exercise; library?: undefined } | { library: LocalStarterExercise; yours?: undefined }

/** How many of them are listed at first. */
const few = 5

/** They are listed below yours, a few at first. A tap makes one yours (which needs a connection) and picks it; refused, it says why. */
function NotYours(props: { others: Other[]; onPick: (exercise: Exercise) => void; onInfo: (libraryId: string) => void }) {
  const { training, exercises: texts, setup } = useT()
  const t = training.extra
  const title = useId()
  const [all, setAll] = useState(false)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const shown = all ? props.others : props.others.slice(0, few)

  async function pick({ yours, library }: Other) {
    if (adding) return
    setAdding(true)
    try {
      if (yours) await restoreExercise(yours)
      props.onPick(yours ? { ...yours, archived: false } : await addFromLibrary({ libraryId: library.id, name: library.name }))
    } catch (e) {
      setError((e as Error).message)
      setAdding(false)
    }
  }

  return (
    <section className="border-t">
      <h3 id={title} className="px-4 pt-3 text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
        {t.others}
      </h3>
      <p className="px-4 pb-1 text-xs text-muted-foreground">{t.othersNote}</p>
      {error && (
        <p role="alert" className="px-4 py-1 text-sm text-destructive">
          {error}
        </p>
      )}
      <ul aria-labelledby={title} className="divide-y">
        {shown.map((other) => {
          const { yours, library } = other
          const Icon = yours ? ArchiveRestore : Plus
          const libraryId = library?.id ?? libraryExercise(yours?.libraryId)?.id
          const name = library?.name ?? yours!.name
          return (
            <li key={library?.id ?? yours!.id} className="flex items-center gap-1 pr-1">
              <button
                type="button"
                aria-label={yours ? texts.archive.restoreName(name) : setup.library.add(name)}
                className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left outline-none hover:bg-muted focus-visible:bg-muted"
                onClick={() => void pick(other)}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span>{name}</span>
                  <span className="truncate text-xs text-muted-foreground">{library ? groupsOf(library).join(', ') : texts.info.yours(true)}</span>
                </span>
                <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              </button>
              {libraryId && (
                <Button
                  variant="ghost"
                  size="icon-lg"
                  className="size-11 text-muted-foreground"
                  aria-label={texts.info.about(name)}
                  onClick={() => props.onInfo(libraryId)}
                >
                  <Info />
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {props.others.length > shown.length && (
        <Button variant="ghost" className="h-11 w-full rounded-none border-t" onClick={() => setAll(true)}>
          {t.more(props.others.length - shown.length)}
        </Button>
      )}
    </section>
  )
}
