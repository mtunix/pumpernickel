import { useRef, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { api } from '../api.ts'
import { starterExercises } from '../../server/starter/exercises.ts'
import { starterGroups, type StarterGroup } from '../../server/starter/groups.ts'

const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' }) === 0

/**
 * Common exercises to add with one tap, found by name or muscle group (server/starter/exercises.ts). One you have
 * already (same name) shows as added. The sheet stays open, so several can be added in a row; onAdded follows each.
 */
export function LibrarySheet(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  have: string[] // names of your exercises, archived ones too
  onAdded: () => void
}) {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<StarterGroup | null>(null)
  const [added, setAdded] = useState<string[]>([]) // added while open, before the list of yours has reloaded
  const [error, setError] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const wanted = query.trim().toLocaleLowerCase()
  const shown = starterExercises.filter(
    (exercise) => exercise.name.toLocaleLowerCase().includes(wanted) && (!group || exercise.groups.includes(group)),
  )
  const isYours = (name: string) => added.includes(name) || props.have.some((have) => sameName(have, name))

  function show(open: boolean) {
    props.onOpenChange(open)
    if (!open) {
      setQuery('')
      setGroup(null)
      setAdded([])
      setError('')
    }
  }

  async function add(name: string) {
    setAdded((names) => [...names, name])
    try {
      await api.post('/api/setup/starter', { exercises: [name] })
      setError('')
      props.onAdded()
    } catch (e) {
      setAdded((names) => names.filter((n) => n !== name))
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
          <SheetTitle className="pr-8">Add from library</SheetTitle>
          <SheetDescription className="sr-only">
            Common exercises with their muscle groups and how their sets are logged. One tap adds one; change it under
            Exercises like any other.
          </SheetDescription>
          <Input
            ref={search}
            type="search"
            aria-label="Find an exercise"
            placeholder="Find an exercise"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div role="group" aria-label="Muscle group" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-0.5">
            {[null, ...starterGroups].map((name) => (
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
                {name ?? 'All'}
              </button>
            ))}
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.length > 0 ? (
            <ul className="divide-y">
              {shown.map((exercise) => {
                const yours = isYours(exercise.name)
                return (
                  <li key={exercise.name}>
                    <button
                      type="button"
                      disabled={yours}
                      aria-label={yours ? `${exercise.name}, added` : `Add ${exercise.name}`}
                      className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted disabled:hover:bg-transparent"
                      onClick={() => add(exercise.name)}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={cn(yours && 'text-muted-foreground')}>{exercise.name}</span>
                        <span className="truncate text-xs text-muted-foreground">{exercise.groups.join(', ')}</span>
                      </span>
                      {yours ? (
                        <Check className="size-5 shrink-0 text-primary" aria-hidden />
                      ) : (
                        <Plus className="size-5 shrink-0 rounded-full border border-dashed p-0.5 text-muted-foreground" aria-hidden />
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-muted-foreground">No exercise in the library matches.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
