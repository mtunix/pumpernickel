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

/**
 * How a linked exercise is done (ExerciseInfo); and the library exercise it is linked to under another name, with the way
 * to undo a link made by mistake. Not that for one called as in the library, in any language: a German sees no
 * "Kniebeuge" under a "Back squat".
 */
export function LibraryLink(props: { exercise: Exercise; onUnlink: () => void; have: Exercise[]; onAdded: () => void }) {
  const { info, library: t } = useT().exercises
  const [infoOpen, setInfoOpen] = useState(false)
  const { libraryId } = props.exercise
  const name = libraryName(libraryId)
  if (!name) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
      <Button variant="ghost" size="sm" className="-ml-2" aria-label={`${info.open}: ${props.exercise.name}`} onClick={() => setInfoOpen(true)}>
        <Info /> {info.open}
      </Button>
      {!isNamedAsLibrary(libraryId!, props.exercise.name) && (
        <span className="flex items-center gap-1">
          {t.in(name)}
          <Button variant="ghost" size="sm" aria-label={t.unlinkName(props.exercise.name, name)} onClick={props.onUnlink}>
            {t.unlink}
          </Button>
        </span>
      )}
      <ExerciseInfo libraryId={libraryId!} name={props.exercise.name} have={props.have} onAdded={props.onAdded} open={infoOpen} onOpenChange={setInfoOpen} />
    </div>
  )
}
