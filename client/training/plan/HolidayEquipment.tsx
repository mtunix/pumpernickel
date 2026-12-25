// What there is on a holiday and what of its week doesn't work with it (HolidayCards.tsx), each to swap one by one.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { type Equipment, equipment, equipmentText, fits } from '../../../shared/training/starter/equipment.ts'
import { neededBy } from '../../../shared/training/starter/exercises.ts'
import { weekdayName } from '../../common/dates.ts'
import { useFocusWhenLost } from '../../common/focus.ts'
import { useT } from '../../i18n/index.ts'
import { EquipmentChips, useEquipmentText } from '../EquipmentChips.tsx'
import { type SwapChoices, SwapSheet, swapsOf } from '../SwapSheet.tsx'
import type { Exercise, Holiday, PlanEntry } from '../types.ts'

const same = (a: Equipment[] | null, b: Equipment[] | null) => a === b || (!!a && !!b && equipmentText(a) === equipmentText(b))

/**
 * "Equipment there", folded away: as usual (what you have, the setting) until something is ticked or unticked. Under
 * it the entries of its week that need something that isn't there, each with the best swap; "Swap" opens the choice,
 * and the one picked takes the entry's place with its sets and reps. Each is swapped by itself. The swaps are worked
 * out anew when plan, exercises or groups are another list.
 */
export function HolidayEquipment(
  props: Pick<SwapChoices, 'exercises' | 'groups'> & {
    holiday: Holiday
    plan: PlanEntry[]
    usual: Equipment[] | null // what you usually have; null: everything
    onSave: (equipment: Equipment[] | null) => Promise<boolean> // false: refused
    onSwap: (entry: PlanEntry, instead: Exercise) => void
  },
) {
  const { holiday, plan, exercises, groups, usual } = props
  const all = useT()
  const t = all.plan.holiday.equipment
  const text = useEquipmentText()
  const [chosen, setChosen] = useState<{ list: Equipment[] | null }>() // shown until the holiday says so
  const [swapping, setSwapping] = useState<number>() // the entry whose sheet is open
  const picked = useRef(0) // the place in the list of the one swapped last
  const block = useRef<HTMLDivElement>(null)
  const whenFocusLost = useFocusWhenLost()
  const saved = holiday.equipment ?? null
  useEffect(() => {
    setChosen((last) => (last && same(last.list, saved) ? undefined : last))
  }, [holiday])
  const there = chosen ? chosen.list : saved
  const have = there ?? usual

  async function choose(list: Equipment[] | null) {
    const now = { list }
    setChosen(now)
    if (!(await props.onSave(list))) setChosen((last) => (last === now ? undefined : last))
  }

  const { week, missing } = useMemo(() => {
    const week = plan.flatMap((entry) => {
      const exercise = exercises.find(({ id }) => id === entry.exerciseId)
      return exercise ? [{ entry, exercise, needs: neededBy(exercise) }] : []
    })
    const missing = week.flatMap(({ entry, exercise, needs }) => {
      if (!needs || fits(needs, have)) return []
      const choices: SwapChoices = {
        exercises,
        groups,
        have,
        onDay: plan.filter(({ weekday }) => weekday === entry.weekday).map(({ exerciseId }) => exerciseId),
      }
      return [{ entry, exercise, lacks: needs.filter((one) => !have!.includes(one)), choices, best: swapsOf(exercise, choices).at(0) }]
    })
    return { week, missing }
  }, [plan, exercises, groups, have])
  const unsaid = [...new Set(week.filter(({ needs }) => !needs).map(({ exercise }) => exercise.name))]
  const open = missing.find(({ entry }) => entry.id === swapping) // (no longer missing: the sheet closes)
  const ticked = have ?? equipment

  /** The Swap button in the place of the one swapped (the next entry's once it is gone), else the last, else the equipment. */
  function afterSwap(at: number) {
    const buttons = [...(block.current?.querySelectorAll<HTMLElement>('[data-swap]') ?? [])]
    return buttons[at] ?? buttons.at(-1) ?? block.current?.querySelector('summary')
  }

  return (
    <div ref={block} className="flex flex-col gap-2">
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">{there ? t.there(text(there)) : t.asUsual}</summary>
        <div className="mt-2 flex flex-col gap-2">
          <EquipmentChips label={t.label} list={ticked} onChange={(list) => void choose(list)} />
          <div className="flex flex-wrap gap-2">
            {ticked.length > 0 && (
              <Button variant="outline" size="sm" onClick={() => void choose([])}>
                {all.exercises.equipment.nothing}
              </Button>
            )}
            {there && (
              <Button variant="outline" size="sm" onClick={() => void choose(null)}>
                {t.backToUsual}
              </Button>
            )}
          </div>
        </div>
      </details>
      {missing.length > 0 ? (
        <>
          <h3 className="text-sm font-medium">{t.missing(missing.length)}</h3>
          <ul aria-label={t.missing(missing.length)} className="divide-y rounded-lg border">
            {missing.map(({ entry, exercise, lacks, best }) => (
              <li key={entry.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span>
                    {weekdayName(entry.weekday)} · {exercise.name}
                  </span>
                  <span className="text-xs text-muted-foreground">{t.lacks(text(lacks))}</span>
                  <span className="text-xs text-muted-foreground">{best ? t.instead(best.name) : all.training.swap.none}</span>
                </span>
                <Button
                  data-swap
                  variant="outline"
                  size="sm"
                  aria-label={t.swapOn(exercise.name, weekdayName(entry.weekday))}
                  onClick={() => setSwapping(entry.id)}
                >
                  {t.swap}
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        there && week.length > unsaid.length && <p className="text-sm text-muted-foreground">{t.allFit}</p>
      )}
      {(there || missing.length > 0) && unsaid.length > 0 && <p className="text-xs text-muted-foreground">{t.unsaid(unsaid.join(', '))}</p>}
      <SwapSheet
        {...(open?.choices ?? { exercises, groups, have, onDay: [] })}
        exercise={open?.exercise}
        text={open ? t.forEntry(weekdayName(open.entry.weekday), open.entry.minutes) : ''}
        clearsReps={!!open?.entry.reps}
        onPick={(instead) => {
          const at = missing.indexOf(open!)
          picked.current = at
          whenFocusLost(() => afterSwap(at)) // the entry goes once the server has the swap
          props.onSwap(open!.entry, instead)
        }}
        onClose={() => setSwapping(undefined)}
        focusAfter={() => afterSwap(picked.current)?.focus()}
      />
    </div>
  )
}
