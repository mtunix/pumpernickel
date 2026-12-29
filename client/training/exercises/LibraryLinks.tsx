// Your exercises and the library's, on Exercises: the link a card shows, and the exercises that could be linked.
import { useRef, useState } from 'react'
import { Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { focusAfter } from '../../common/focus.ts'
import { useT } from '../../i18n/index.ts'
import type { Exercise } from '../types.ts'
import { ExerciseInfo } from './ExerciseInfo.tsx'
import { isNamedAsLibrary, libraryName } from './library.ts'

/**
 * Your exercises that look like library ones, folded away, each with a Link. Linking takes it off the list, and the
 * focus goes on: to the next Link, after the last one to the summary, and with none left to `next`.
 */
export function Suggestions(props: {
  suggestions: { exercise: Exercise; libraryId: string }[]
  onLink: (exercise: Exercise, libraryId: string) => void
  next: React.RefObject<HTMLElement | null>
}) {
  const { exercises: t, setup } = useT()
  const summary = useRef<HTMLElement>(null)
  const links = useRef(new Map<number, HTMLButtonElement>())

  function link({ exercise, libraryId }: { exercise: Exercise; libraryId: string }) {
    const after = props.suggestions.slice(props.suggestions.findIndex((other) => other.exercise.id === exercise.id) + 1)
    focusAfter(
      () => props.onLink(exercise, libraryId), // the list without it (and without another like it)
      () => after.map((other) => links.current.get(other.exercise.id)).find(Boolean) ?? summary.current ?? props.next.current,
    )
  }

  return (
    <details className="text-sm text-muted-foreground">
      <summary ref={summary} className="cursor-pointer font-medium text-foreground">
        {t.library.found(props.suggestions.length)}
      </summary>
      <p className="mt-2">{t.library.foundText}</p>
      <ul aria-label={t.library.list} className="mt-2 divide-y rounded-lg border">
        {props.suggestions.map((suggestion) => {
          const { id, name } = suggestion.exercise
          const called = libraryName(suggestion.libraryId)!
          return (
            <li key={id} className="flex items-center gap-2 px-3 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-foreground">{name}</span>
                <span className="text-xs">{t.library.in(called)}</span>
              </span>
              <Button
                ref={(button) => {
                  if (button) links.current.set(id, button)
                  else links.current.delete(id)
                }}
                variant="outline"
                size="sm"
                aria-label={setup.library.linkName(name, called)}
                onClick={() => link(suggestion)}
              >
                {setup.library.link}
              </Button>
            </li>
          )
        })}
      </ul>
    </details>
  )
}

/** The i of a linked exercise: how it is done (ExerciseInfo). */
export function HowToButton(props: { exercise: Exercise; have: Exercise[]; onAdded: () => void }) {
  const { info } = useT().exercises
  const [open, setOpen] = useState(false)
  const { libraryId, name } = props.exercise
  if (!libraryName(libraryId)) return null
  return (
    <>
      <Button variant="ghost" size="icon" className="relative z-1 text-muted-foreground" aria-label={`${info.open}: ${name}`} onClick={() => setOpen(true)}>
        <Info />
      </Button>
      <ExerciseInfo libraryId={libraryId!} name={name} have={props.have} onAdded={props.onAdded} open={open} onOpenChange={setOpen} />
    </>
  )
}

/**
 * The library exercise one is linked to under another name, with the way to undo a link made by mistake. Nothing for one
 * called as in the library, in any language: a German sees no "Kniebeuge" under a "Back squat".
 */
export function LibraryLink(props: { exercise: Exercise; onUnlink: () => void }) {
  const { library: t } = useT().exercises
  const { libraryId } = props.exercise
  const name = libraryName(libraryId)
  if (!name || isNamedAsLibrary(libraryId!, props.exercise.name)) return null
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground">
      {t.in(name)}
      <Button variant="ghost" size="sm" aria-label={t.unlinkName(props.exercise.name, name)} onClick={props.onUnlink}>
        {t.unlink}
      </Button>
    </span>
  )
}
