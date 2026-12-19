// The reminders per time of day on More → Supplements (SupplementsPage.tsx); the server sends them (server/reminders/).
import { useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import type { Slot } from './supplement-types.ts'

/**
 * Reminders per time of day: the times in use (and any with a reminder), each with its Remind by (empty: none), saved
 * when the field is left. While the ntfy reminders are off it says where to switch them on.
 */
export function SlotReminders(props: { slots: Slot[]; inUse: Set<string>; onSaved: (slots: Slot[]) => void }) {
  const t = useT()
  const remindersOn = useRemindersOn()
  const shown = props.slots.filter((slot) => props.inUse.has(slot.key) || slot.remindBy)
  if (!shown.length) return null
  return (
    <Card>
      <section aria-labelledby="slot-reminders" className="contents">
        <CardHeader>
          <h2 id="slot-reminders" className="font-heading text-base font-semibold">
            {t.supplements.reminders.title}
          </h2>
          <CardDescription>{t.supplements.reminders.description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {shown.map((slot) => (
            <SlotReminder key={slot.key} slot={slot} onSaved={props.onSaved} />
          ))}
          {remindersOn === false && <p className="text-xs text-muted-foreground">{t.supplements.reminders.off(t.app.morePages.profile)}</p>}
        </CardContent>
      </section>
    </Card>
  )
}

function SlotReminder(props: { slot: Slot; onSaved: (slots: Slot[]) => void }) {
  const t = useT()
  const [value, setValue] = useState(props.slot.remindBy ?? '')
  useEffect(() => setValue(props.slot.remindBy ?? ''), [props.slot.remindBy])

  function save() {
    if (value === (props.slot.remindBy ?? '')) return
    api.put<Slot[]>(`/api/supplements/slots/${props.slot.key}`, { remindBy: value || null }).then(props.onSaved, () => {})
  }

  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="font-medium">{props.slot.name}</span>
      <Input
        type="time"
        className="w-32"
        aria-label={t.supplements.reminders.remindAt(props.slot.name)}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
      />
    </label>
  )
}

/** Whether the ntfy reminders are switched on (undefined while unknown, e.g. offline). */
function useRemindersOn() {
  const [on, setOn] = useState<boolean>()
  useEffect(() => {
    api.get<{ enabled: boolean }>('/api/reminders').then(
      (r) => setOn(r.enabled),
      () => {},
    )
  }, [])
  return on
}
