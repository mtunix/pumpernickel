import { useState } from 'react'
import { Plus, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useOpened } from '../common/opened.ts'
import { usePageData } from '../common/page-data.ts'
import { NutrientPreview } from './AmountStep.tsx'
import type { Combo } from './diary-types.ts'
import { ArchivedToggle } from '../common/ArchivedToggle.tsx'
import { useT } from '../i18n/index.ts'
import { draftTotals, itemBody } from './ItemRows.tsx'
import { ItemsEditor } from './ItemsEditor.tsx'
import { formatKcal } from '../common/units.ts'

/** More → Foods → Combos: the list (active / archived) and the editor. A meal on Today can be saved as a combo too. */
export function CombosPanel() {
  const t = useT()
  const [archived, setArchived] = useState(false)
  const [editing, edit, close] = useOpened<Combo | 'new'>()

  const list = usePageData<Combo[]>(`/api/combos${archived ? '?archived=1' : ''}`, { keep: true })
  const combos = list.data

  if (editing)
    return <ComboEditor key={editing === 'new' ? 'new' : editing.id} combo={editing === 'new' ? undefined : editing} onDone={() => (close(), list.reload())} />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <ArchivedToggle value={archived} onChange={setArchived} />
        <Button size="lg" className="h-10" onClick={() => edit('new')}>
          <Plus /> {t.foods.combos.newCombo}
        </Button>
      </div>
      {combos && combos.length === 0 && <p className="text-sm text-muted-foreground">{archived ? t.foods.combos.noArchived : t.foods.combos.empty}</p>}
      {combos && combos.length > 0 && (
        <Card className="gap-0 py-0">
          <ul aria-label={t.foods.combos.list} className="divide-y">
            {combos.map((combo) => (
              <li key={combo.id}>
                <button type="button" className="flex w-full flex-col px-4 py-3 text-left outline-none focus-visible:bg-muted" onClick={() => edit(combo)}>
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

/** A combo's editor: its foods (their amounts can be changed again when logging) and their total. */
function ComboEditor(props: { combo?: Combo; onDone: () => void }) {
  const { combo } = props
  const t = useT()
  return (
    <ItemsEditor
      saved={combo && { ...combo, url: `/api/combos/${combo.id}`, deleteUrl: `/api/combos/${combo.id}` }}
      url="/api/combos"
      texts={{
        new: t.foods.combos.newCombo,
        all: t.foods.combos.allCombos,
        form: t.foods.combos.form,
        items: t.foods.combos.foods,
        itemsTitle: t.foods.combos.foods,
        add: t.foods.combos.addFood,
        enterEveryAmount: t.foods.combos.enterEveryAmount,
        create: t.foods.combos.create,
      }}
      body={(drafts) => ({ items: drafts.map(itemBody) })}
      onDone={props.onDone}
    >
      {(drafts) => drafts.length > 0 && <NutrientPreview nutrients={draftTotals(drafts)} label={t.foods.combos.total} />}
    </ItemsEditor>
  )
}
