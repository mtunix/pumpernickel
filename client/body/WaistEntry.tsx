import { useRef, useState } from 'react'
import { Ruler, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '../common/api.ts'
import { writes } from '../offline/writes.ts'
import { addDays, formatShortDayOrDate } from '../common/dates.ts'
import { focusAfter, useFocusWhenLost } from '../common/focus.ts'
import { useOpened } from '../common/opened.ts'
import { type PageData, usePageData } from '../common/page-data.ts'
import type { Measured, Waist } from './body-types.ts'
import type { WaistEvery } from '../../shared/waist.ts'
import { useWaistEvery } from './waist-setting.ts'
import { useT } from '../i18n/index.ts'
import { cmToShown, formatLength, formatNumber, inputNumber, lengthUnit, parseNumber, shownToCm, type UnitSystem, useUnits } from '../common/units.ts'

/** "81 cm", "32.5 in". */
const length1 = (cm: number, units: UnitSystem) => formatLength(cm, units)

/** The waist of a date, for its WaistEntry; nothing to load where the person doesn't measure it. */
export const useWaist = (date: string, measured = true) => usePageData<Waist>(measured ? `/api/waist/${date}` : null)

/** Due, asked for every so many days (null: never), when the last one isn't in that many days up to the date. */
export const isWaistDue = (waist: Waist, date: string, every: WaistEvery) => every !== null && (!waist.last || waist.last.date <= addDays(date, -every))

/**
 * The waist in the weight card: the last measurement with the neck and the Navy body fat, and the fields for the shown
 * date, there like the weight's when it is due, else once opened.
 */
export function WaistEntry(props: {
  date: string
  save: (request: Promise<unknown>) => Promise<boolean>
  waist: PageData<Waist> // useWaist(date): the page's, which folds the weight card once the waist is measured
}) {
  const { waist } = props
  const shown = waist.data
  const [open, openForm, closeForm] = useOpened<true>()
  const every = useWaistEvery()
  const due = !!shown && isWaistDue(shown, props.date, every)
  const entry = useRef<HTMLDivElement>(null)
  // Where the focus goes when what had it goes: what opens the form, or the field of a due one; the folded card's line,
  // where the waist measured folds it.
  const opener = () =>
    entry.current?.closest('[hidden]')
      ? entry.current.closest('[data-slot=card]')?.querySelector<HTMLElement>('[data-slot=card-content]:not([hidden]) button')
      : entry.current?.querySelector<HTMLElement>('[data-opens-form], input')
  const whenFocusLost = useFocusWhenLost()
  const units = useUnits()
  const t = useT().today.waist

  // props.save is the Today screen's: a refused change says why at the top, and the numbers there load again.
  async function run(request: Promise<unknown>) {
    if (await props.save(request)) {
      whenFocusLost(opener)
      closeForm()
    }
    waist.reload()
  }

  return (
    <div ref={entry} className="flex flex-col gap-2 border-t pt-3" aria-label={t.title} role="group">
      <div className="flex items-center gap-2 text-sm">
        <Ruler className="size-4 text-muted-foreground" aria-hidden />
        <span className="flex-1 text-muted-foreground">
          {shown?.last ? (
            <>
              {t.title} <span className="font-medium text-foreground tabular-nums">{length1(shown.last.cm, units)}</span>
              {shown.last.date !== props.date && ` · ${formatShortDayOrDate(shown.last.date, props.date)}`}
            </>
          ) : (
            t.notMeasured
          )}
        </span>
        {!open && !due && (
          <Button data-opens-form variant="link" size="sm" className="h-7 px-0" onClick={() => openForm(true)}>
            {shown?.cm != null ? t.change : t.measure}
          </Button>
        )}
      </div>
      {shown?.last && !open && (
        <p className="pl-6 text-xs text-muted-foreground">
          {shown.lastNeck ? (
            <>
              {t.neck(length1(shown.lastNeck.cm, units))}
              {shown.bodyFatPct !== null && (
                <>
                  {' · '}
                  {t.bodyFat} <span className="font-medium text-foreground tabular-nums">{formatNumber(shown.bodyFatPct, { digits: 0 })} %</span> {t.navyMethod}
                </>
              )}
            </>
          ) : (
            t.addNeck
          )}
        </p>
      )}
      {(open || due) && shown && (
        <WaistForm
          key={`${props.date}-${units}`} // (never one's text on another date or in other units)
          date={props.date}
          cm={shown.cm}
          neckCm={shown.neckCm}
          lastNeck={shown.lastNeck?.date !== props.date ? shown.lastNeck : null}
          onSave={(cm, neckCm) => run(api.send(writes.waist({ date: props.date }, { cm, neckCm })))}
          onDelete={() => run(api.send(writes.waist({ date: props.date }, null)))}
          onCancel={due ? undefined : () => focusAfter(closeForm, opener)}
        />
      )}
    </div>
  )
}

function WaistForm(props: {
  date: string
  cm: number | null
  neckCm: number | null
  lastNeck: Measured | null // an earlier one, which a waist without a neck is paired with
  onSave: (cm: number, neckCm: number | null) => void
  onDelete: () => void
  onCancel?: () => void // not opened by a tap: none, and it doesn't take the focus
}) {
  const t = useT()
  const units = useUnits()
  const unit = lengthUnit(units)
  // as typed: in inches the exact cm are stored (32.5 in = 82.55 cm), so they show as typed again
  const typed = (cm: number | null) => (cm === null ? '' : inputNumber(cmToShown(cm, units), 2))
  const [value, setValue] = useState(typed(props.cm))
  const [neck, setNeck] = useState(typed(props.neckCm))
  // left as shown it stays exact: 82 cm are 32.28 in, which would be 81.99 cm
  const toCm = (text: string, stored: number | null) => (stored !== null && text === typed(stored) ? stored : shownToCm(parseNumber(text), units))
  const imperial = units === 'imperial'

  function submit(event: React.FormEvent) {
    event.preventDefault()
    props.onSave(toCm(value, props.cm), neck.trim() ? toCm(neck, props.neckCm) : null)
  }

  return (
    <form className="flex flex-col gap-1.5" onSubmit={submit}>
      <div className="flex gap-2">
        <Input
          aria-label={t.today.waist.waistField(unit)}
          placeholder={t.today.waist.waistField(unit)}
          inputMode="decimal"
          className="flex-1"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          pattern={imperial ? '\\d{2}([.,]\\d{1,2})?' : '\\d{2,3}([.,]\\d{1,2})?'}
          required
          autoFocus={!!props.onCancel}
        />
        <Input
          aria-label={t.today.waist.neckField(unit)}
          placeholder={props.lastNeck ? t.today.waist.neck(formatLength(props.lastNeck.cm, units, { unit: false })) : t.today.waist.neckField(unit)}
          inputMode="decimal"
          className="flex-1"
          value={neck}
          onChange={(e) => setNeck(e.target.value)}
          pattern={imperial ? '\\d{1,2}([.,]\\d{1,2})?' : '\\d{2}([.,]\\d{1,2})?'}
        />
        <Button type="submit" variant="outline">
          {t.common.save}
        </Button>
        {props.cm !== null ? (
          <Button type="button" variant="ghost" size="icon" className="text-muted-foreground" aria-label={t.today.waist.delete} onClick={props.onDelete}>
            <Trash2 />
          </Button>
        ) : (
          props.onCancel && (
            <Button type="button" variant="ghost" onClick={props.onCancel}>
              {t.common.cancel}
            </Button>
          )
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {t.today.waist.howTo}
        {props.lastNeck ? t.today.waist.keepNeck(length1(props.lastNeck.cm, units), formatShortDayOrDate(props.lastNeck.date, props.date)) : ''}.
      </p>
    </form>
  )
}
