import { useRef, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { getLocale, useT } from '../i18n/index.ts'
import { groupsOf } from '../../shared/training/starter/exercises.ts'
import { localStarter, type LocalStarterExercise } from '../../shared/training/starter/localized.ts'
import type { Exercise } from '../training/types.ts'

const sameName = (a: string, b: string) => a.localeCompare(b, getLocale(), { sensitivity: 'base' }) === 0

/**
 * Common exercises to add with one tap, found by name or muscle group (shared/training/starter/exercises.ts). One you
 * have already (added from here, whatever its name is now, or of the same name) shows as added. The sheet stays open, so
 * several can be added in a row; onAdded follows each.
 */
export function LibrarySheet(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  have: Exercise[] // your exercises, archived ones too
  onAdded: () => void
}) {
  const t = useT().setup.library
  const starter = localStarter() // in the language shown: the groups are names in it
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [added, setAdded] = useState<string[]>([]) // (ids) added while open, before the list of yours has reloaded
  const [error, setError] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const wanted = query.trim().toLocaleLowerCase()
  const shown = starter.exercises.filter((exercise) => exercise.name.toLocaleLowerCase().includes(wanted) && (!group || groupsOf(exercise).includes(group)))
  const isYours = ({ id, name }: LocalStarterExercise) => added.includes(id) || props.have.some((have) => have.libraryId === id || sameName(have.name, name))

  function show(open: boolean) {
    props.onOpenChange(open)
    if (!open) {
      setQuery('')
      setGroup(null)
      setAdded([])
      setError('')
    }
  }

  async function add(id: string) {
    setAdded((ids) => [...ids, id])
    try {
      await api.post('/api/setup/starter', { exercises: [id] })
      setError('')
      props.onAdded()
    } catch (e) {
      setAdded((ids) => ids.filter((other) => other !== id))
      setError((e as Error).message)
    }
  }

  return (
    <Sheet open={props.open} onOpenChange={show}>
      <SheetContent
        side="center"
        className="mx-auto max-h-[80dvh] max-w-xl gap-0 overflow-hidden"
        onOpenAutoFocus={(e) => {
          if (!search.current) return focusSheet(e)
          e.preventDefault()
          search.current.focus()
        }}
      >
        <div className="flex flex-col gap-2 border-b px-4 pt-4 pb-3">
          <SheetTitle className="pr-8">{t.title}</SheetTitle>
          <SheetDescription className="sr-only">{t.description}</SheetDescription>
          <Input ref={search} type="search" aria-label={t.find} placeholder={t.find} value={query} onChange={(e) => setQuery(e.target.value)} />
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
                const yours = isYours(exercise)
                return (
                  <li key={exercise.id}>
                    <button
                      type="button"
                      disabled={yours}
                      aria-label={yours ? t.added(exercise.name) : t.add(exercise.name)}
                      className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted disabled:hover:bg-transparent"
                      onClick={() => add(exercise.id)}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={cn(yours && 'text-muted-foreground')}>{exercise.name}</span>
                        <span className="flex text-xs text-muted-foreground">
                          <span className="truncate">{groupsOf(exercise).join(', ')}</span>
                          {exercise.perSide && <span className="shrink-0 whitespace-pre"> · {t.perSide}</span>}
                        </span>
                      </span>
                      {yours ? (
                        <Check className="size-5 shrink-0 text-success" aria-hidden />
                      ) : (
                        <Plus className="size-5 shrink-0 rounded-full border border-dashed p-0.5 text-muted-foreground" aria-hidden />
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-muted-foreground">{t.none}</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
