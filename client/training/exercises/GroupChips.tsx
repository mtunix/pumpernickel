import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useT } from '../../i18n/index.ts'
import type { Exercise, Group } from '../types.ts'
import { libraryMuscles, type Muscles, tapGroup } from './muscles.ts'

/**
 * The muscle groups an exercise trains, each tapped to a main one, one that helps, and off (muscles.ts); under them why
 * a tap changed nothing, and the library's muscles for one linked to it that has others.
 */
export function GroupChips(props: { exercise: Exercise; groups: Group[]; onSave: (muscles: Muscles) => void }) {
  const t = useT().exercises.muscles
  const [kept, setKept] = useState('') // the only main group, tapped while others help
  const chips = useRef<HTMLDivElement>(null)
  const { exercise, groups } = props
  const library = libraryMuscles(exercise, groups)
  const names = (ids: number[]) =>
    groups
      .filter(({ id }) => ids.includes(id))
      .map((group) => group.name)
      .join(', ')

  function tap(group: Group) {
    const muscles = tapGroup(exercise, group.id)
    setKept(muscles ? '' : group.name)
    if (muscles) props.onSave(muscles)
  }

  return (
    <>
      <div ref={chips} className="flex flex-wrap gap-1">
        {groups.map((group) => (
          <GroupChip
            key={group.id}
            name={group.name}
            checked={exercise.groupIds.includes(group.id)}
            helps={!!exercise.secondaryGroupIds?.includes(group.id)}
            onChange={() => tap(group)}
          />
        ))}
      </div>
      {kept && (
        <p role="status" className="text-xs text-muted-foreground">
          {t.onlyMain(kept)}
        </p>
      )}
      {library && (
        <div className="flex flex-col items-start text-xs text-muted-foreground">
          <p>{t.library(names(library.primary), names(library.secondary))}</p>
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2.5"
            aria-label={t.useLibraryName(exercise.name)}
            onClick={() => {
              setKept('')
              props.onSave(library.muscles)
              chips.current?.querySelector('input')?.focus() // (this button goes)
            }}
          >
            {t.useLibrary}
          </Button>
        </div>
      )}
    </>
  )
}

/** A checkbox that looks like a pill: filled for a main muscle, outlined (and half ticked) for one that helps. */
function GroupChip(props: { name: string; checked: boolean; helps: boolean; onChange: () => void }) {
  const t = useT().exercises.muscles
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (input.current) input.current.indeterminate = props.helps // (no attribute has it, and each click clears it)
  })
  return (
    <label
      className={cn(
        'cursor-pointer rounded-full border px-2.5 py-0.5 text-[13px] transition-colors select-none has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
        props.checked && (props.helps ? 'border-primary bg-primary/15' : 'border-primary bg-primary text-primary-foreground'),
      )}
    >
      <input ref={input} type="checkbox" className="sr-only" checked={props.checked} onChange={props.onChange} />
      {props.name}
      {props.helps && <span className="sr-only">{t.helps}</span>}
    </label>
  )
}
