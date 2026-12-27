// The Plan page's plans (PlanPage.tsx): the one shown with its start and note, and starting a new one.
import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { ConfirmDialog } from '../../common/ConfirmDialog.tsx'
import { addDays, formatShortDate } from '../../common/dates.ts'
import { useDraft } from '../../common/use-draft.ts'
import { useT } from '../../i18n/index.ts'
import type { Plan } from '../types.ts'
import { DateInput, dateOr } from './DateInput.tsx'
import { planOn, planRange } from './plan-dates.ts'

/**
 * Which plan is shown (each applies from its start until the next one starts), its start date and note, and starting
 * a new plan: a copy of the last one, so only what changes needs editing. Only the last plan can be deleted. Folded
 * (a holiday shown): the plan of today, with the way back to it.
 */
export function PlansCard(props: {
  plans: Plan[]
  shown: Plan
  today: string
  readOnly: boolean
  folded: boolean
  onShow: (id: number) => void
  onSave: (changed: { startsOn: string; note: string }) => Promise<boolean> // false: refused
  onStart: (startsOn: string, note: string) => void
  onDelete: () => void
}) {
  const { plans, shown, today } = props
  const t = useT()
  const { values, field, change, leave } = useDraft({ startsOn: shown.startsOn, note: shown.note }, props.onSave, {
    tidy: ({ startsOn, note }, saved) => ({ startsOn: dateOr(startsOn, saved.startsOn), note: note.trim() }),
  })
  const current = planOn(plans, today)
  const last = plans[plans.length - 1]
  const state = shown.id === current?.id ? 'current' : props.readOnly ? 'ended' : 'upcoming'

  const header = (description: string) => (
    <CardHeader>
      <h2 className="font-heading text-base font-semibold">{planRange(shown, today)}</h2>
      <CardDescription>{description}</CardDescription>
      <CardAction>
        <Badge variant={state === 'current' ? 'default' : 'outline'}>{t.plan.plans[state]}</Badge>
      </CardAction>
    </CardHeader>
  )

  if (props.folded)
    return (
      <Card role="region" aria-label={t.plan.plans.label}>
        {header(t.plan.holiday.usualPlan)}
        <CardFooter className="gap-2 border-t bg-muted/50 py-3">
          <Button variant="outline" onClick={() => props.onShow(shown.id)}>
            {t.plan.plans.showPlan}
          </Button>
          <NewPlanButton last={last} today={today} onStart={props.onStart} />
        </CardFooter>
      </Card>
    )
  return (
    <Card role="region" aria-label={t.plan.plans.label}>
      {header(plans.length === 1 ? t.plan.plans.onlyOne : props.readOnly ? t.plan.plans.earlier : t.plan.plans.later)}
      <CardContent className="flex flex-col gap-3">
        {plans.length > 1 && (
          <NativeSelect className="w-full" aria-label={t.plan.plans.planToShow} value={shown.id} onChange={(e) => props.onShow(Number(e.target.value))}>
            {[...plans].reverse().map((plan) => (
              <NativeSelectOption key={plan.id} value={plan.id}>
                {planRange(plan, today)}
                {plan.note && ` · ${plan.note}`}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        {props.readOnly ? (
          shown.note && <p className="text-sm">{shown.note}</p>
        ) : (
          <>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="w-12">{t.plan.plans.starts}</span>
              <DateInput label={t.plan.plans.startsOn} value={values.startsOn} onChange={(startsOn) => change({ startsOn })} onLeave={leave} />
            </label>
            <Input aria-label={t.plan.plans.note} placeholder={t.plan.plans.notePlaceholder} {...field('note')} />
          </>
        )}
      </CardContent>
      <CardFooter className="gap-2 border-t bg-muted/50 py-3">
        <NewPlanButton last={last} today={today} onStart={props.onStart} />
        {plans.length > 1 && shown.id === last.id && (
          <ConfirmDialog
            title={t.plan.plans.deleteTitle}
            text={t.plan.plans.deleteText(formatShortDate(plans[plans.length - 2].startsOn))}
            confirm={t.common.delete}
            destructive
            onConfirm={props.onDelete}
          >
            <Button variant="ghost" className="ml-auto text-muted-foreground">
              <Trash2 /> {t.plan.plans.deletePlan}
            </Button>
          </ConfirmDialog>
        )}
      </CardFooter>
    </Card>
  )
}

function NewPlanButton(props: { last: Plan; today: string; onStart: (startsOn: string, note: string) => void }) {
  const t = useT()
  const earliest = addDays(props.last.startsOn, 1)
  const suggested = props.today >= earliest ? props.today : earliest
  const [open, setOpen] = useState(false)
  const [startsOn, setStartsOn] = useState(suggested)
  const [note, setNote] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!open) return // (tapped again while the dialog fades out)
    setOpen(false)
    props.onStart(startsOn, note.trim())
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(open) => {
        setOpen(open)
        if (open) {
          setStartsOn(suggested)
          setNote('')
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="outline" data-new="plan">
          <Plus /> {t.plan.newPlan.button}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form onSubmit={submit} className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>{t.plan.newPlan.title}</AlertDialogTitle>
            <AlertDialogDescription>{t.plan.newPlan.text(planRange(props.last, props.today, true))}</AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-center gap-2 text-sm">
            <span className="w-12 text-muted-foreground">{t.plan.plans.starts}</span>
            <DateInput label={t.plan.newPlan.startsOn} min={earliest} value={startsOn} onChange={setStartsOn} required />
          </label>
          <Input aria-label={t.plan.newPlan.note} placeholder={t.plan.newPlan.notePlaceholder} value={note} onChange={(e) => setNote(e.target.value)} />
          <AlertDialogFooter>
            <AlertDialogCancel type="button">{t.common.cancel}</AlertDialogCancel>
            <Button type="submit" disabled={!startsOn || startsOn < earliest}>
              <Plus /> {t.plan.newPlan.start}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}
