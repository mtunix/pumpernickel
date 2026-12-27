import { useEffect, useRef, useState } from 'react'
import { Ruler, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '../common/api.ts'
import { writes } from '../offline/writes.ts'
import { formatShortDayOrDate } from '../common/dates.ts'
import { focusAfter, useFocusWhenLost } from '../common/focus.ts'
import { usePageData } from '../common/page-data.ts'
import type { Measured, Waist } from './body-types.ts'
import { useT } from '../i18n/index.ts'
import { cmToShown, formatLength, formatNumber, inputNumber, lengthUnit, parseNumber, shownToCm, type UnitSystem, useUnits } from '../common/units.ts'

/** "81 cm", "32.5 in". */
const length1 = (cm: number, units: UnitSystem) => formatLength(cm, units)

/**
 * The waist line in the weight card: the last measurement with the neck and the Navy body fat, and (opened) fields for
 * the shown date. About weekly.
 */
export function WaistEntry(props: {
  date: string
  save: (request: Promise<unknown>) => Promise<boolean>
  onLoaded?: (waist: Waist) => void // each answer, e.g. for the weight card to fold once the waist is measured
}) {
  const waist = usePageData<Waist>(`/api/waist/${props.date}`)
  const shown = waist.data
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null) // where the focus goes when the form with it closes
  const whenFocusLost = useFocusWhenLost()
  const { onLoaded } = props
  const units = useUnits()
  const t = useT().today.waist

  useEffect(() => setOpen(false), [props.date])
  useEffect(() => {
    if (shown) onLoaded?.(shown)
  }, [shown, onLoaded])

  // props.save is the Today screen's: a refused change says why at the top, and the numbers there load again.
  async function run(request: Promise<unknown>) {
    if (await props.save(request)) {
      whenFocusLost(() => opener.current)
      setOpen(false)
    }
    waist.reload()
  }

  return (
    <div className="flex flex-col gap-2 border-t pt-3" aria-label={t.title} role="group">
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
        {!open && (
          <Button ref={opener} variant="link" size="sm" className="h-7 px-0" onClick={() => setOpen(true)}>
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
      {open && shown && (
        <WaistForm
          date={props.date}
          cm={shown.cm}
          neckCm={shown.neckCm}
          lastNeck={shown.lastNeck?.date !== props.date ? shown.lastNeck : null}
          onSave={(cm, neckCm) => run(api.send(writes.waist({ date: props.date }, { cm, neckCm })))}
          onDelete={() => run(api.send(writes.waist({ date: props.date }, null)))}
          onCancel={() =>
            focusAfter(
              () => setOpen(false),
              () => opener.current,
            )
          }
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
  onCancel: () => void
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
          autoFocus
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
          <Button type="button" variant="ghost" onClick={props.onCancel}>
            {t.common.cancel}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {t.today.waist.howTo}
        {props.lastNeck ? t.today.waist.keepNeck(length1(props.lastNeck.cm, units), formatShortDayOrDate(props.lastNeck.date, props.date)) : ''}.
      </p>
    </form>
  )
}
