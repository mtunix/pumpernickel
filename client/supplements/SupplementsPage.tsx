// More → Supplements: the list and its state. Its parts are next to it: a supplement's card (SupplementCard.tsx) with
// its form (SupplementForm.tsx, also adding one) and its history (History.tsx, PeriodForm.tsx), the timing hints
// (TimingHints.tsx) and the reminders per time of day (SlotReminders.tsx). Today's card is SupplementsCard.tsx.
import { useEffect, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { api } from '../common/api.ts'
import { ArchivedToggle } from '../common/ArchivedToggle.tsx'
import { localToday } from '../common/dates.ts'
import { useT } from '../i18n/index.ts'
import { type SupplementListItem, type Slot } from './supplement-types.ts'
import { timingHints } from './supplement-hints.ts'
import { formatWeight, useUnits } from '../common/units.ts'
import { SupplementCard } from './SupplementCard.tsx'
import { AddSupplement } from './SupplementForm.tsx'
import { SlotReminders } from './SlotReminders.tsx'
import { TimingHints } from './TimingHints.tsx'

/** More → Supplements: what you take, the usual dose, creatine's water, the days taken and filling in past periods. */
export function SupplementsPage() {
  const t = useT()
  const today = localToday()
  const [archived, setArchived] = useState(false)
  const [list, setList] = useState<SupplementListItem[]>()
  const [open, setOpen] = useState<number>()
  const [error, setError] = useState('')
  const [slots, setSlots] = useSlots()

  function load() {
    api.get<SupplementListItem[]>(`/api/supplements?date=${today}${archived ? '&archived=1' : ''}`).then(setList, () => {})
  }
  useEffect(load, [archived, today])

  /** Sends a change; a refused one says why at the top. Resolves to whether it went through. */
  async function run(request: Promise<unknown>) {
    try {
      await request
      setError('')
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      load()
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Alert variant="destructive" className="sticky top-16 z-10">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <ArchivedToggle value={archived} onChange={setArchived} />
      {!archived && list && <TimingHints hints={timingHints(list)} />}
      {list && list.length === 0 && <p className="text-muted-foreground">{archived ? t.supplements.page.noArchived : t.supplements.page.empty}</p>}
      {list?.map((item) => (
        <SupplementCard
          key={item.id}
          item={item}
          today={today}
          slots={slots}
          others={list.filter((other) => other.id !== item.id && !other.archived)}
          open={open === item.id}
          onToggle={() => setOpen(open === item.id ? undefined : item.id)}
          run={run}
        />
      ))}
      {!archived && <AddSupplement run={run} slots={slots} others={list ?? []} />}
      {!archived && list && <SlotReminders slots={slots} inUse={new Set(list.map((item) => item.slot ?? 'any'))} onSaved={setSlots} />}
      <CreatineNote />
    </div>
  )
}

function CreatineNote() {
  const t = useT()
  const units = useUnits()
  return (
    <details className="text-sm text-muted-foreground">
      <summary className="cursor-pointer font-medium text-foreground">{t.supplements.note.title}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <p>{t.supplements.note.water(formatWeight(1, units))}</p>
        <p>{t.supplements.note.model}</p>
        <p>{t.supplements.note.weight}</p>
      </div>
    </details>
  )
}

/** The times of day in their order, with their names and reminders; [] until loaded (the form then has no times to pick). */
function useSlots() {
  const [slots, setSlots] = useState<Slot[]>([])
  useEffect(() => {
    api.get<Slot[]>('/api/supplements/slots').then(setSlots, () => {})
  }, [])
  return [slots, setSlots] as const
}
