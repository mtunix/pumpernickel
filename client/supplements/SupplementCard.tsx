// A supplement on More → Supplements (SupplementsPage.tsx): its line and, opened, its form (SupplementForm.tsx), its
// history (History.tsx) and archiving or deleting it. Not Today's card of the supplements: that is SupplementsCard.tsx.
import { Archive, ArchiveRestore, ChevronDown, Droplets, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { formatShortDayOrDate, formatTime } from '../common/dates.ts'
import { getT, useT } from '../i18n/index.ts'
import { amountText, scheduleText, type SupplementListItem, type Slot } from './supplement-types.ts'
import { SupplementForm, type Other, type Run } from './SupplementForm.tsx'
import { History } from './History.tsx'

/** "taken on 27 of the last 28 days", "taken on 3 of 4 training days in the last 28 days", "taken on 5 days of the last 28". */
function takenText(item: SupplementListItem) {
  const t = getT().supplements.page
  const full = item.full28 ?? item.days28
  if (item.due28 === null) return t.takenOnDays(item.days28)
  if (item.due28 === undefined || item.schedule === undefined || item.schedule === 'daily')
    return full === item.days28 ? t.takenOn(item.days28) : t.fullAndPartly(full, item.days28 - full)
  const training = item.schedule === 'training'
  return full === item.days28 ? t.takenOnDue(item.days28, item.due28, training) : t.fullAndPartlyDue(full, item.days28 - full, item.due28, training)
}

export function SupplementCard(props: {
  item: SupplementListItem
  today: string
  slots: Slot[]
  others: Other[] // the other active supplements, for the timing hints
  open: boolean
  onToggle: () => void
  run: Run
}) {
  const { item } = props
  const t = useT()
  const remindBy = props.slots.find((slot) => slot.key === (item.slot ?? 'any'))?.remindBy // its time's reminder
  return (
    <Card className="gap-0 py-0">
      <button
        type="button"
        aria-expanded={props.open}
        onClick={props.onToggle}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left outline-none focus-visible:bg-muted"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 font-medium">
            {item.name}
            {item.waterKg !== null && (
              <Badge variant="secondary">
                <Droplets /> {t.supplements.page.holdsWater}
              </Badge>
            )}
          </span>
          <span className="text-sm text-muted-foreground">
            {amountText(item.dose, item.unit)}
            {item.slot && item.slot !== 'any' && ` · ${props.slots.find((slot) => slot.key === item.slot)?.name ?? ''}`}
            {scheduleText(item) && ` · ${scheduleText(item)}`}
            {remindBy && ` · ${t.supplements.page.reminder(formatTime(remindBy))}`} · {takenText(item)}
            {item.lastTaken && item.lastTaken !== props.today && `, ${t.supplements.page.last(formatShortDayOrDate(item.lastTaken, props.today))}`}
          </span>
        </span>
        <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', props.open && 'rotate-180')} aria-hidden />
      </button>
      {props.open && (
        <CardContent className="flex flex-col gap-5 border-t py-4">
          <SupplementForm
            initial={item}
            slots={props.slots}
            others={props.others}
            submitLabel={t.common.save}
            onSubmit={(fields) => props.run(api.put(`/api/supplements/${item.id}`, fields))}
          />
          <History item={item} today={props.today} run={props.run} />
          <div className="flex flex-wrap gap-2 border-t pt-4">
            {item.archived ? (
              <>
                <Button variant="outline" onClick={() => props.run(api.put(`/api/supplements/${item.id}`, { archived: false }))}>
                  <ArchiveRestore /> {t.supplements.page.restore}
                </Button>
                <Button variant="ghost" className="text-destructive" onClick={() => props.run(api.delete(`/api/supplements/${item.id}`))}>
                  <Trash2 /> {t.supplements.page.deleteForGood}
                  {item.logged > 0 && ` ${t.supplements.page.withDays(item.logged)}`}
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => props.run(api.delete(`/api/supplements/${item.id}`))}>
                {item.logged > 0 ? (
                  <>
                    <Archive /> {t.common.archive}
                  </>
                ) : (
                  <>
                    <Trash2 /> {t.common.delete}
                  </>
                )}
              </Button>
            )}
          </div>
          {!item.archived && item.logged > 0 && <p className="-mt-3 text-xs text-muted-foreground">{t.supplements.page.archivedNote(item.waterKg !== null)}</p>}
        </CardContent>
      )}
    </Card>
  )
}
