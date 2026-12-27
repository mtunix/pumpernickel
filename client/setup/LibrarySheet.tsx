import { useRef, useState } from 'react'
import { ArchiveRestore, Check, Info, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import { groupsOf } from '../../shared/training/starter/exercises.ts'
import { localStarter, type LocalStarterExercise } from '../../shared/training/starter/localized.ts'
import { libraryFinds, librarySuggestions } from '../../shared/training/starter/match.ts'
import { ExerciseInfo } from '../training/exercises/ExerciseInfo.tsx'
import { ownOf } from '../training/exercises/library.ts'
import { restoreExercise } from '../training/exercises/yours.ts'
import type { Exercise } from '../training/types.ts'

/**
 * Common exercises to add with one tap, found by name or muscle group (shared/training/starter/exercises.ts). One you
 * have already (added from here, whatever its name is now, or of the same name) shows as added, one you archived with a
 * tap to restore it; one that one of yours
 * looks like ("You have it as Dips") can be linked to it, or added anyway. The sheet stays open, so several can be added
 * in a row; onAdded follows each. The i of each opens how it is done (ExerciseInfo).
 */
export function LibrarySheet(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  have: Exercise[] // your exercises, archived ones too
  onAdded: () => void
}) {
  const search = useRef<HTMLInputElement>(null)
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent
        side="center"
        className="mx-auto max-h-[80dvh] max-w-xl gap-0 overflow-hidden"
        onOpenAutoFocus={(e) => {
          if (!search.current) return focusSheet(e)
          e.preventDefault()
          search.current.focus()
        }}
      >
        <LibraryList search={search} have={props.have} onAdded={props.onAdded} />
      </SheetContent>
    </Sheet>
  )
}

/** What is in the sheet: only there while it is open, so a closed one compares no names and forgets what was typed. */
function LibraryList(props: { search: React.RefObject<HTMLInputElement | null>; have: Exercise[]; onAdded: () => void }) {
  const { setup, exercises: texts } = useT()
  const t = setup.library
  const starter = localStarter() // in the language shown: the groups are names in it
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [added, setAdded] = useState<string[]>([]) // (ids) added while open, before the list of yours has reloaded
  const [error, setError] = useState('')
  const [info, setInfo] = useState<{ libraryId: string; open: boolean }>()
  const shown = starter.exercises.filter((exercise) => libraryFinds(exercise, query) && (!group || groupsOf(exercise).includes(group)))

  const similar = new Map(
    librarySuggestions(props.have)
      .toReversed()
      .map(({ exercise, libraryId }) => [libraryId, exercise]),
  ) // (of several, the first)

  const add = (id: string) => have(id, () => api.post('/api/setup/starter', { exercises: [id] }))
  const link = (id: string, yours: Exercise) => have(id, () => api.put(`/api/exercises/${yours.id}/library`, { libraryId: id }))

  /** Shows the library exercise of this id as added at once, and no longer if the request that makes it so fails. */
  async function have(id: string, request: () => Promise<unknown>) {
    setAdded((ids) => [...ids, id])
    try {
      await request()
      setError('')
      props.onAdded()
    } catch (e) {
      setAdded((ids) => ids.filter((other) => other !== id))
      setError((e as Error).message)
    }
  }

  const infoButton = ({ id, name }: LocalStarterExercise) => (
    <Button
      variant="ghost"
      size="icon-lg"
      className="size-11 text-muted-foreground"
      aria-label={texts.info.about(name)}
      onClick={() => setInfo({ libraryId: id, open: true })}
    >
      <Info />
    </Button>
  )

  return (
    <>
      <div className="flex flex-col gap-2 border-b px-4 pt-4 pb-3">
        <SheetTitle className="pr-8">{t.title}</SheetTitle>
        <SheetDescription className="sr-only">{t.description}</SheetDescription>
        <Input ref={props.search} type="search" aria-label={t.find} placeholder={t.find} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div role="group" aria-label={t.group} className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-0.5">
          {[null, ...starter.groups].map((name) => (
            <button
              key={name ?? 'all'}
              type="button"
              aria-pressed={group === name}
              className={cn(
                'shrink-0 rounded-full border px-2.5 py-1 text-[13px] whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                group === name && 'border-primary bg-primary text-primary-foreground',
              )}
              onClick={() => setGroup(name)}
            >
              {name ?? t.all}
            </button>
          ))}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {shown.length > 0 ? (
          <ul className="divide-y">
            {shown.map((exercise) => {
              const own = ownOf(props.have, exercise)
              const archived = own?.archived && !added.includes(exercise.id) ? own : undefined
              const yours = !archived && (!!own || added.includes(exercise.id))
              const like = own || yours ? undefined : similar.get(exercise.id)
              if (like)
                return (
                  <li key={exercise.id} className="flex flex-col gap-2 py-2 pr-1 pl-4">
                    <span className="flex items-center gap-1">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span>{exercise.name}</span>
                        <span className="text-xs text-muted-foreground">{t.yours(like.name, like.archived)}</span>
                      </span>
                      {infoButton(exercise)}
                    </span>
                    <span className="flex flex-wrap gap-2">
                      <Button size="sm" aria-label={t.linkName(like.name, exercise.name)} onClick={() => link(exercise.id, like)}>
                        {t.link}
                      </Button>
                      <Button size="sm" variant="outline" aria-label={t.addAnywayName(exercise.name)} onClick={() => add(exercise.id)}>
                        {t.addAnyway}
                      </Button>
                    </span>
                  </li>
                )
              return (
                <li key={exercise.id} className="flex items-center gap-1 pr-1">
                  <button
                    type="button"
                    disabled={yours}
                    aria-label={yours ? t.added(exercise.name) : archived ? texts.archive.restoreName(archived.name) : t.add(exercise.name)}
                    className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left outline-none hover:bg-muted focus-visible:bg-muted disabled:hover:bg-transparent"
                    onClick={() => (archived ? have(exercise.id, () => restoreExercise(archived)) : add(exercise.id))}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={cn(yours && 'text-muted-foreground')}>{exercise.name}</span>
                      {archived && <span className="text-xs text-muted-foreground">{texts.info.yours(true)}</span>}
                      <span className="flex text-xs text-muted-foreground">
                        <span className="truncate">{groupsOf(exercise).join(', ')}</span>
                        {exercise.perSide && <span className="shrink-0 whitespace-pre"> · {t.perSide}</span>}
                      </span>
                    </span>
                    {yours ? (
                      <Check className="size-5 shrink-0 text-success" aria-hidden />
                    ) : archived ? (
                      <ArchiveRestore className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                    ) : (
                      <Plus className="size-5 shrink-0 rounded-full border border-dashed p-0.5 text-muted-foreground" aria-hidden />
                    )}
                  </button>
                  {infoButton(exercise)}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="px-4 py-6 text-center text-muted-foreground">{t.none}</p>
        )}
      </div>
      {info && <ExerciseInfo {...info} have={props.have} onAdded={props.onAdded} onOpenChange={(open) => setInfo({ ...info, open })} />}
    </>
  )
}
