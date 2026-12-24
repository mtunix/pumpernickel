import { useState } from 'react'
import { Archive, ArchiveRestore, ChevronLeft, CircleAlert, Plus, Star, Trash2, X } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { useBusy } from '../common/use-busy.ts'
import { NutrientPreview } from './AmountStep.tsx'
import type { Combo } from './diary-types.ts'
import { ArchivedToggle } from '../common/ArchivedToggle.tsx'
import { useT } from '../i18n/index.ts'
import { amountProblem, draftOf, draftTotals, itemBody, ItemPicker, ItemRow } from './ItemRows.tsx'
import { formatKcal } from '../common/units.ts'

/** More → Foods → Combos: the list (active / archived) and the editor. A meal on Today can be saved as a combo too. */
export function CombosPanel() {
  const t = useT()
  const [archived, setArchived] = useState(false)
  const [editing, setEditing] = useState<Combo | 'new'>()

  const list = usePageData<Combo[]>(`/api/combos${archived ? '?archived=1' : ''}`, { keep: true })
  const combos = list.data

  if (editing)
    return (
      <ComboEditor
        key={editing === 'new' ? 'new' : editing.id}
        combo={editing === 'new' ? undefined : editing}
        onDone={() => (setEditing(undefined), list.reload())}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <ArchivedToggle value={archived} onChange={setArchived} />
        <Button size="lg" className="h-10" onClick={() => setEditing('new')}>
          <Plus /> {t.foods.combos.newCombo}
        </Button>
      </div>
      {combos && combos.length === 0 && <p className="text-sm text-muted-foreground">{archived ? t.foods.combos.noArchived : t.foods.combos.empty}</p>}
      {combos && combos.length > 0 && (
        <Card className="gap-0 py-0">
          <ul aria-label={t.foods.combos.list} className="divide-y">
            {combos.map((combo) => (
              <li key={combo.id}>
                <button
                  type="button"
                  className="flex w-full flex-col px-4 py-3 text-left outline-none focus-visible:bg-muted"
                  onClick={() => setEditing(combo)}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{combo.name}</span>
                    {combo.favourite && <Star className="size-3.5 shrink-0 fill-current text-amber-500" aria-label={t.foods.favourite} />}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {[t.foods.kcal(formatKcal(combo.totals.kcal ?? 0)), combo.items.map((item) => item.food.name).join(', ')].join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

/** Name, foods with amounts (changeable again when logging), favourite. */
function ComboEditor(props: { combo?: Combo; onDone: () => void }) {
  const { combo } = props
  const t = useT()
  const [name, setName] = useState(combo?.name ?? '')
  const [drafts, setDrafts] = useState(() => combo?.items.map((item) => draftOf(item)) ?? [])
  const [favourite, setFavourite] = useState(combo?.favourite ?? false)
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
    const problem = amountProblem(drafts, t.foods.combos.enterEveryAmount)
    if (problem) return setError(problem)
    const body = { name, favourite, items: drafts.map(itemBody) }
    void run(() => send(combo ? api.put(`/api/combos/${combo.id}`, body) : api.post('/api/combos', body)))
  }

  if (picking)
    return (
      <ItemPicker title={t.foods.combos.addFood} onCancel={() => setPicking(false)} onAdd={(draft) => (setDrafts([...drafts, draft]), setPicking(false))} />
    )

  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" className="self-start" onClick={props.onDone}>
        <ChevronLeft /> {t.foods.combos.allCombos}
      </Button>
      {error && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{combo ? combo.name : t.foods.combos.newCombo}</h2>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={submit} aria-label={t.foods.combos.form}>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{t.common.name}</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <section aria-label={t.foods.combos.foods} className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{t.foods.combos.foods}</h3>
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
                          aria-label={t.foods.recipes.remove(draft.food.name)}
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
                <Plus /> {t.foods.combos.addFood}
              </Button>
            </section>
            {drafts.length > 0 && <NutrientPreview nutrients={draftTotals(drafts)} label={t.foods.combos.total} />}
            <label className="flex items-center justify-between gap-3 text-sm font-medium">
              {t.foods.favourite}
              <Switch checked={favourite} onCheckedChange={setFavourite} aria-label={t.foods.favourite} />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" className="h-11 flex-1 text-base" disabled={!drafts.length || busy}>
                {combo ? t.common.save : t.foods.combos.create}
              </Button>
              {combo && !combo.archived && (
                <Button type="button" variant="outline" size="lg" className="h-11" onClick={() => send(api.put(`/api/combos/${combo.id}`, { archived: true }))}>
                  <Archive /> {t.common.archive}
                </Button>
              )}
              {combo?.archived && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="h-11"
                  onClick={() => send(api.put(`/api/combos/${combo.id}`, { archived: false }))}
                >
                  <ArchiveRestore /> {t.foods.restore}
                </Button>
              )}
              {combo && (
                <Button type="button" variant="destructive" size="lg" className="h-11" onClick={() => send(api.delete(`/api/combos/${combo.id}`))}>
                  <Trash2 /> {t.common.delete}
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
