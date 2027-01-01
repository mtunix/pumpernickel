import { useState } from 'react'
import { ChevronLeft, CircleAlert, Plus, X } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { api } from '../common/api.ts'
import { useBusy } from '../common/use-busy.ts'
import { useT } from '../i18n/index.ts'
import { ArchiveButtons } from './ArchiveButtons.tsx'
import type { FoodItem, Item } from './diary-types.ts'
import { amountProblem, draftOf, ItemPicker, ItemRow, type ItemDraft } from './ItemRows.tsx'

/** What is being edited, as it is saved. */
type Saved = {
  name: string
  favourite: boolean
  archived: boolean
  items: Item[]
  url: string // takes its changes (PUT)
  deleteUrl?: string // none: it can't be deleted
}

type Texts = {
  /** The title of a new one. */
  new: string
  /** Back to the list. */
  all: string
  form: string
  items: string
  itemsTitle: string
  add: string
  enterEveryAmount: string
  create: string
}

/**
 * The editor of a named list of foods with amounts, a recipe or a combo: name, foods (added with the picker, changed,
 * removed), favourite, and the buttons that save, archive, restore and delete. An amount missing or over the limit is
 * said and nothing is sent. What only one of them has stays with its caller, which also keeps the state of it (this
 * page makes way for the picker meanwhile): `children` shows it between the foods and the favourite, `body` sends it.
 */
export function ItemsEditor(props: {
  saved?: Saved // none: a new one
  url: string // takes a new one (POST)
  texts: Texts
  /** Under the title. */
  note?: string
  /** Why a food can't be added, or null. */
  check?: (food: FoodItem) => string | null
  /** What is sent besides the name and the favourite, the foods included; or what is wrong with it (the amounts are right by then). */
  body: (drafts: ItemDraft[]) => Record<string, unknown> | string
  children: (drafts: ItemDraft[]) => React.ReactNode
  /** Saved, archived, restored, deleted, or left as it was. */
  onDone: () => void
}) {
  const { saved, texts } = props
  const t = useT()
  const [name, setName] = useState(saved?.name ?? '')
  const [drafts, setDrafts] = useState(() => saved?.items.map((item) => draftOf(item)) ?? [])
  const [favourite, setFavourite] = useState(saved?.favourite ?? false)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  async function send(request: Promise<unknown>) {
    try {
      await request
      props.onDone()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const problem = amountProblem(drafts, texts.enterEveryAmount)
    if (problem) return setError(problem)
    const rest = props.body(drafts)
    if (typeof rest === 'string') return setError(rest)
    const body = { name, favourite, ...rest }
    void run(() => send(saved ? api.put(saved.url, body) : api.post(props.url, body)))
  }

  if (picking)
    return (
      <ItemPicker
        title={texts.add}
        check={props.check}
        onCancel={() => setPicking(false)}
        onAdd={(draft) => (setDrafts([...drafts, draft]), setPicking(false))}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" className="self-start" onClick={props.onDone}>
        <ChevronLeft /> {texts.all}
      </Button>
      {error && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{saved ? saved.name : texts.new}</h2>
          {props.note && <p className="text-sm text-muted-foreground">{props.note}</p>}
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={submit} aria-label={texts.form}>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{t.common.name}</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>

            <section aria-label={texts.items} className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{texts.itemsTitle}</h3>
              {drafts.length > 0 && (
                <ul className="flex flex-col divide-y rounded-lg border px-3">
                  {drafts.map((draft) => (
                    <ItemRow
                      key={draft.key}
                      draft={draft}
                      onChange={(changed) => setDrafts(drafts.map((d) => (d.key === changed.key ? changed : d)))}
                      trailing={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t.foods.item.remove(draft.food.name)}
                          onClick={() => setDrafts(drafts.filter((d) => d !== draft))}
                        >
                          <X />
                        </Button>
                      }
                    />
                  ))}
                </ul>
              )}
              <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setPicking(true)}>
                <Plus /> {texts.add}
              </Button>
            </section>

            {props.children(drafts)}

            <label className="flex items-center justify-between gap-3 text-sm font-medium">
              {t.foods.favourite}
              <Switch checked={favourite} onCheckedChange={setFavourite} aria-label={t.foods.favourite} />
            </label>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" className="h-11 flex-1 text-base" disabled={!drafts.length || busy}>
                {saved ? t.common.save : texts.create}
              </Button>
              {saved && (
                <ArchiveButtons
                  archived={saved.archived}
                  onArchive={(archived) => send(api.put(saved.url, { archived }))}
                  onDelete={saved.deleteUrl === undefined ? undefined : () => send(api.delete(saved.deleteUrl!))}
                />
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
