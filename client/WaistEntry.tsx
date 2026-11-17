import { useEffect, useState } from 'react'
import { Ruler, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from './api.ts'
import { formatShortDay } from './dates.ts'
import { useOnSynced } from './offline/status.ts'

export type Waist = { date: string; cm: number | null; last: { date: string; cm: number } | null }

const cm1 = (cm: number) => String(Math.round(cm * 10) / 10)

/** The waist line in the weight card: the last measurement, and (opened) a field for the shown date. About weekly. */
export function WaistEntry(props: { date: string; save: (request: Promise<unknown>) => Promise<boolean> }) {
  const [waist, setWaist] = useState<Waist>()
  const [open, setOpen] = useState(false)
  const shown = waist?.date === props.date ? waist : undefined

  function load() {
    api.get<Waist>(`/api/waist/${props.date}`).then(setWaist, () => {})
  }

  useEffect(() => {
    load()
    setOpen(false)
  }, [props.date])
  useOnSynced(load)

  async function run(request: Promise<unknown>) {
    if (await props.save(request)) setOpen(false)
    load()
  }

  return (
    <div className="flex flex-col gap-2 border-t pt-3" aria-label="Waist" role="group">
      <div className="flex items-center gap-2 text-sm">
        <Ruler className="size-4 text-muted-foreground" aria-hidden />
        <span className="flex-1 text-muted-foreground">
          {shown?.last ? (
            <>
              Waist <span className="font-medium text-foreground tabular-nums">{cm1(shown.last.cm)} cm</span>
              {shown.last.date !== props.date && ` · ${formatShortDay(shown.last.date)}`}
            </>
          ) : (
            'Waist: not measured yet'
          )}
        </span>
        {!open && (
          <Button variant="link" size="sm" className="h-7 px-0" onClick={() => setOpen(true)}>
            {shown?.cm != null ? 'Change waist' : 'Measure waist'}
          </Button>
        )}
      </div>
      {open && shown && (
        <WaistForm
          cm={shown.cm}
          onSave={(cm) => run(api.put(`/api/waist/${props.date}`, { cm }))}
          onDelete={() => run(api.delete(`/api/waist/${props.date}`))}
          onCancel={() => setOpen(false)}
        />
      )}
    </div>
  )
}

function WaistForm(props: { cm: number | null; onSave: (cm: number) => void; onDelete: () => void; onCancel: () => void }) {
  const [value, setValue] = useState(props.cm === null ? '' : String(props.cm))

  function submit(event: React.FormEvent) {
    event.preventDefault()
    props.onSave(Number(value.replace(',', '.')))
  }

  return (
    <form className="flex flex-col gap-1.5" onSubmit={submit}>
      <div className="flex gap-2">
        <Input
          aria-label="Waist (cm)"
          placeholder="Waist (cm)"
          inputMode="decimal"
          className="flex-1"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          pattern="\d{2,3}([.,]\d)?"
          required
          autoFocus
        />
        <Button type="submit" variant="outline">
          Save
        </Button>
        {props.cm !== null ? (
          <Button type="button" variant="ghost" size="icon" className="text-muted-foreground" aria-label="Delete waist" onClick={props.onDelete}>
            <Trash2 />
          </Button>
        ) : (
          <Button type="button" variant="ghost" onClick={props.onCancel}>
            Cancel
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">About once a week: at the navel, in the morning, relaxed, after breathing out.</p>
    </form>
  )
}
