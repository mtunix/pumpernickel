import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useT } from '../../i18n/index.ts'
import { useUnits, weightUnit } from '../../common/units.ts'
import { bandColours, bandLimits, type Band, type BandColour, type BandInput, isBand, isBandRange } from '../../../shared/training/bands.ts'
import { bandRangeText } from '../bands.ts'
import { BandSwatch } from '../Swatch.tsx'
import { loadText, parseKg } from '../sets.ts'
import { ArchivableCard, type FormActions } from './ArchivableCard.tsx'

/**
 * The bands you own (More → Exercises), by the middle of their range as the server lists them: each with its colour,
 * range and how many. Archived, never deleted: the sets done with one keep it.
 */
export function BandsCard() {
  return (
    <ArchivableCard<Band, BandInput>
      url="/api/bands"
      texts={useT().exercises.bands}
      line={(band) => <BandLine band={band} />}
      form={(band, actions) => <BandForm band={band} {...actions} />}
      lowRows
    />
  )
}

/** A band in one line: swatch, name, range and, of more than one, how many. */
function BandLine({ band }: { band: Band }) {
  const t = useT().exercises.bands
  const units = useUnits()
  return (
    <>
      <BandSwatch colour={band.colour} />
      <span className="min-w-0 flex-1 truncate font-medium">{band.name}</span>
      <span className="text-sm tabular-nums">{bandRangeText(band.minKg, band.maxKg, units)}</span>
      {band.owned > 1 && <span className="w-8 text-sm text-muted-foreground tabular-nums">{t.owned(band.owned)}</span>}
    </>
  )
}

/**
 * A band's fields: colour (choosing one names a band still unnamed, or named after the colour before), name, the range
 * in the units shown (To left empty: the one value printed on it) and how many. Save stays off until it is a band
 * (shared/training/bands.ts, as the server checks it), and while it is being sent (busy). Opened it has the focus itself, so no keyboard covers it.
 */
function BandForm({ band, busy, onSave, onCancel }: { band?: Band } & FormActions<BandInput>) {
  const all = useT()
  const t = all.exercises.bands
  const units = useUnits()
  const unit = weightUnit(units)
  const [colour, setColour] = useState<BandColour | ''>(band?.colour ?? '')
  const [name, setName] = useState(band?.name ?? '')
  const [from, setFrom] = useState(loadText(band?.minKg ?? null, units))
  const [to, setTo] = useState(band && band.maxKg !== band.minKg ? loadText(band.maxKg, units) : '')
  const [owned, setOwned] = useState(band?.owned ?? 1)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => form.current?.focus(), [])

  const minKg = parseKg(from, units, band?.minKg)
  const toKg = parseKg(to, units, band?.maxKg)
  const maxKg = toKg === null ? minKg : toKg // empty: one value
  const input = { name: name.trim(), colour, minKg, maxKg, owned }
  const valid = isBand(input)
  const fromInvalid = minKg === undefined || (typeof minKg === 'number' && !isBandRange(minKg, minKg))
  const toInvalid = toKg === undefined || (typeof toKg === 'number' && typeof minKg === 'number' && !isBandRange(minKg, toKg))

  function chooseColour(chosen: BandColour) {
    if (!name.trim() || (colour && name.trim() === t.colours[colour])) setName(t.colours[chosen])
    setColour(chosen)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (isBand(input)) onSave(input)
  }

  const field = 'h-9 bg-background tabular-nums'
  return (
    <form
      ref={form}
      tabIndex={-1}
      aria-label={band ? t.form.edit : t.form.new}
      className="flex flex-col gap-2 rounded-lg bg-muted p-3 outline-none"
      onSubmit={submit}
    >
      <div className="flex items-center gap-2">
        {colour && <BandSwatch colour={colour} />}
        <NativeSelect
          className="rounded-lg bg-background"
          aria-label={t.form.colour}
          value={colour}
          onChange={(e) => chooseColour(e.target.value as BandColour)}
        >
          <NativeSelectOption value="" disabled>
            {t.form.chooseColour}
          </NativeSelectOption>
          {bandColours.map((choice) => (
            <NativeSelectOption key={choice} value={choice}>
              {t.colours[choice]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Input
          aria-label={t.form.name}
          autoComplete="off"
          maxLength={bandLimits.maxName}
          className={`${field} flex-1`}
          placeholder={all.common.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Input
          inputMode="decimal"
          autoComplete="off"
          aria-label={t.form.from(unit)}
          aria-invalid={fromInvalid}
          className={`${field} w-18 text-center`}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <span aria-hidden>–</span>
        <Input
          inputMode="decimal"
          autoComplete="off"
          aria-label={t.form.to(unit)}
          aria-invalid={toInvalid}
          className={`${field} w-18 text-center`}
          placeholder={t.form.toPlaceholder}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <span className="text-xs text-muted-foreground">{unit}</span>
        <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          {t.form.owned}
          <NativeSelect className="rounded-lg bg-background" aria-label={t.form.owned} value={owned} onChange={(e) => setOwned(Number(e.target.value))}>
            {Array.from({ length: bandLimits.maxOwned }, (_, i) => i + 1).map((count) => (
              <NativeSelectOption key={count} value={count}>
                {count}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {all.common.cancel}
        </Button>
        <Button type="submit" size="sm" disabled={!valid || busy}>
          {all.common.save}
        </Button>
      </div>
    </form>
  )
}
