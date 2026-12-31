import { useEffect, useRef, useState } from 'react'
import { Archive, ArchiveRestore, ArrowUp, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import { useT } from '../../i18n/index.ts'
import { type Gym, type GymColour, type GymInput, gymLimits, isGym, nameTwice, swatches, type Swatch as SwatchName } from '../../../shared/training/climbs.ts'
import { Swatch } from '../Swatch.tsx'
import { colourLabel, swatchFills } from '../gyms.ts'
import { ArchivableCard, type FormActions } from './ArchivableCard.tsx'

/**
 * The gyms you boulder in (More → Exercises): each with the colours of its boulders, easiest first. Archived, never
 * deleted: the boulders climbed keep their colour. add: with the form for one open, if there is none in use yet (from
 * the card on Training).
 */
export function GymsCard({ add = false }: { add?: boolean }) {
  return (
    <ArchivableCard<Gym, GymInput>
      url="/api/gyms"
      texts={useT().exercises.gyms}
      line={(gym) => <GymLine gym={gym} />}
      form={(gym, actions) => <GymForm gym={gym} {...actions} />}
      addFirst={add}
      reloadRefused // (the colours may have changed since the form was opened)
    />
  )
}

/** A gym's name and its colours in a row, easiest first (those not archived). */
function GymLine({ gym }: { gym: Gym }) {
  const t = useT().exercises.gyms
  const colours = gym.colours.filter((colour) => !colour.archived)
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="truncate font-medium">{gym.name}</span>
      {colours.length > 0 && (
        <ul aria-label={t.form.colours} className="flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
          {colours.map((colour) => (
            <li key={colour.id} className="flex max-w-full items-center gap-1">
              <Swatch fill={swatchFills[colour.swatch]} className="size-3" data-swatch={colour.swatch} />
              <span className="truncate">{colour.name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** A colour's row in the form: one of the gym's (with its id) or a new one, whose name and looks may still be empty. */
type Row = Omit<GymColour, 'id' | 'swatch'> & { key: number; id?: number; swatch: SwatchName | '' }

/**
 * The rows of an open form once the gym is loaded again (before → now), so that saving it undoes nothing done elsewhere:
 * what the person left as it was follows, what they changed stays, and a colour new there comes in after the one it
 * follows there.
 */
function mergedRows(rows: Row[], before: Gym, now: Gym): Row[] {
  const merged = rows.map((row): Row => {
    const was = before.colours.find((colour) => colour.id === row.id)
    const is = now.colours.find((colour) => colour.id === row.id)
    if (!was || !is) return row
    return {
      ...row,
      name: row.name === was.name ? is.name : row.name,
      swatch: row.swatch === was.swatch ? is.swatch : row.swatch,
      archived: row.archived === was.archived ? is.archived : row.archived,
    }
  })
  now.colours.forEach((colour, i) => {
    if (merged.some((row) => row.id === colour.id)) return
    const after = i === 0 ? -1 : merged.findIndex((row) => row.id === now.colours[i - 1].id)
    merged.splice(after + 1, 0, { ...colour, key: nextKey(merged) })
  })
  return merged
}

const nextKey = (rows: Row[]) => Math.max(-1, ...rows.map((row) => row.key)) + 1

/**
 * A gym's fields: its name and its colours, easiest first: how each looks (choosing it names a colour still unnamed, or
 * named after the looks before) and its name; a button moves one towards easier. A colour of the gym is archived and
 * restored, one not saved yet taken out. Rows left empty are none. Save stays off until it is a gym
 * (shared/training/climbs.ts, as the server checks it), and says so when two colours in use have one name, and while it
 * is being sent (busy). The gym loaded again meanwhile (it was changed elsewhere) is taken in under what was changed here.
 * Opened, a new one has the focus in its name; one to change on the form itself, so no keyboard covers its colours.
 */
function GymForm({ gym, busy, onSave, onCancel }: { gym?: Gym } & FormActions<GymInput>) {
  const all = useT()
  const t = all.exercises.gyms
  const [name, setName] = useState(gym?.name ?? '')
  const [rows, setRows] = useState<Row[]>(() =>
    gym ? gym.colours.map((colour, key) => ({ ...colour, key })) : [{ key: 0, name: '', swatch: '', archived: false }],
  )
  const form = useRef<HTMLFormElement>(null)
  const nameField = useRef<HTMLInputElement>(null)
  useEffect(() => (gym ? form : nameField).current?.focus(), [])
  const loaded = useRef(gym)
  useEffect(() => {
    const before = loaded.current
    loaded.current = gym
    if (!before || !gym || before === gym) return
    setName((name) => (name === before.name ? gym.name : name))
    setRows((rows) => mergedRows(rows, before, gym))
  }, [gym])

  const input = {
    name: name.trim(),
    colours: rows
      .filter((row) => row.id !== undefined || row.swatch || row.name.trim())
      .map(({ id, name, swatch, archived }) => ({ ...(id !== undefined && { id }), name: name.trim(), swatch, archived })),
  }
  const valid = isGym(input)
  const twice = nameTwice(input.colours)

  const change = (key: number, changed: Partial<Row>) => setRows(rows.map((row) => (row.key === key ? { ...row, ...changed } : row)))
  const add = () => setRows([...rows, { key: nextKey(rows), name: '', swatch: '', archived: false }])

  function chooseLooks(row: Row, swatch: SwatchName) {
    const unnamed = !row.name.trim() || (row.swatch && row.name.trim() === t.swatches[row.swatch])
    change(row.key, { swatch, ...(unnamed && { name: t.swatches[swatch] }) })
  }

  function moveUp(index: number) {
    const moved = [...rows]
    moved.splice(index - 1, 2, rows[index], rows[index - 1])
    setRows(moved)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (isGym(input)) onSave(input)
  }

  return (
    <form
      ref={form}
      tabIndex={-1}
      aria-label={gym ? t.form.edit : t.form.new}
      className="flex flex-col gap-3 rounded-lg bg-muted p-3 outline-none"
      onSubmit={submit}
    >
      <Input
        ref={nameField}
        aria-label={t.form.name}
        autoComplete="off"
        maxLength={gymLimits.maxName}
        className="h-9 bg-background"
        placeholder={t.form.name}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="flex flex-col gap-2">
        <p className="text-xs text-muted-foreground">{t.form.colours}</p>
        <ol aria-label={t.form.colours} className="flex flex-col gap-2">
          {rows.map((row, index) => {
            const named = row.name.trim() ? colourLabel({ ...row, name: row.name.trim() }, rows) : t.form.colourNumber(index + 1)
            return (
              <li key={row.key} className={cn('flex items-center gap-1', row.archived && 'opacity-60')}>
                {/* The dot shows the choice, its words only read out: the name beside it needs the room on a small phone. */}
                <span className="relative shrink-0">
                  <NativeSelect
                    className="w-15 rounded-lg bg-background text-transparent"
                    aria-label={t.form.looks}
                    value={row.swatch}
                    onChange={(e) => chooseLooks(row, e.target.value as SwatchName)}
                  >
                    <NativeSelectOption value="" disabled>
                      {t.form.looks}
                    </NativeSelectOption>
                    {swatches.map((choice) => (
                      <NativeSelectOption key={choice} value={choice}>
                        {t.swatches[choice]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                  <Swatch fill={row.swatch ? swatchFills[row.swatch] : undefined} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" />
                </span>
                <Input
                  aria-label={t.form.colourName}
                  autoComplete="off"
                  maxLength={gymLimits.maxName}
                  className="h-9 min-w-0 flex-1 bg-background"
                  placeholder={t.form.colourName}
                  value={row.name}
                  onChange={(e) => change(row.key, { name: e.target.value })}
                />
                <Button type="button" variant="ghost" size="icon-sm" aria-label={t.form.easier(named)} disabled={index === 0} onClick={() => moveUp(index)}>
                  <ArrowUp />
                </Button>
                {row.id === undefined ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t.form.remove(named)}
                    onClick={() => setRows(rows.filter((other) => other.key !== row.key))}
                  >
                    <X />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={row.archived ? t.restoreName(named) : t.archiveName(named)}
                    onClick={() => change(row.key, { archived: !row.archived })}
                  >
                    {row.archived ? <ArchiveRestore /> : <Archive />}
                  </Button>
                )}
              </li>
            )
          })}
        </ol>
        <p role="status" className="text-xs text-destructive empty:hidden">
          {twice && t.form.nameTwice(twice)}
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" className="mr-auto" disabled={rows.length >= gymLimits.maxColours} onClick={add}>
          <Plus /> {t.form.addColour}
        </Button>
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
