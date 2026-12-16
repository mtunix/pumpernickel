import { useEffect, useState } from 'react'
import { Archive, ArchiveRestore, ChevronLeft, CircleAlert, Plus, Star, Trash2, X } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { api } from './api.ts'
import { useBusy } from './use-busy.ts'
import { NutrientPreview } from './AmountStep.tsx'
import type { FoodNutrients, Recipe } from './diary-types.ts'
import { ArchivedToggle } from './ArchivedToggle.tsx'
import { amountOf, draftOf, draftTotals, itemBody, ItemPicker, ItemRow, type ItemDraft } from './ItemRows.tsx'
import { foodAmountUnit, formatFoodAmount, formatNumber, inputNumber, parseNumber, useUnits } from './units.ts'

/** "500" → 500, "" → null (not given), anything else → NaN. */
const optionalNumber = (text: string) => (text.trim() === '' ? null : parseNumber(text))

/** As the server works it out (server/diary/recipe-nutrients.ts): per 100 g of the cooked (or raw) weight, one portion. */
export function recipePreview(drafts: ItemDraft[], cookedWeight: number | null, servings: number | null) {
  const raw = drafts.reduce((total, draft) => total + (amountOf(draft) || 0), 0)
  const weight = cookedWeight ?? raw
  const totals = draftTotals(drafts)
  const scaled = (factor: number) =>
    Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, value === null ? null : value * factor])) as FoodNutrients
  return { raw, weight, per100: scaled(weight > 0 ? 100 / weight : 0), portion: servings ? { amount: weight / servings, nutrients: scaled(1 / servings) } : null }
}

/** More → Foods → Recipes: the list (active / archived) and the editor. openId opens that recipe straight away. */
export function RecipesPanel(props: { openId?: number }) {
  const [archived, setArchived] = useState(false)
  const [recipes, setRecipes] = useState<Recipe[]>()
  const [editing, setEditing] = useState<Recipe | 'new'>()
  const units = useUnits()
  const portionWeight = (grams: number) => (units === 'metric' ? `${formatNumber(grams, { digits: 0 })} g` : formatFoodAmount(grams, 'g', units))

  function load() {
    api.get<Recipe[]>(`/api/recipes${archived ? '?archived=1' : ''}`).then(setRecipes)
  }

  useEffect(load, [archived])
  useEffect(() => {
    if (props.openId) api.get<Recipe>(`/api/recipes/${props.openId}`).then(setEditing)
  }, [props.openId])

  if (editing)
    return (
      <RecipeEditor
        key={editing === 'new' ? 'new' : editing.foodId}
        recipe={editing === 'new' ? undefined : editing}
        onDone={() => (setEditing(undefined), load())}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <ArchivedToggle value={archived} onChange={setArchived} />
        <Button size="lg" className="h-10" onClick={() => setEditing('new')}>
          <Plus /> New recipe
        </Button>
      </div>
      {recipes && recipes.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {archived ? 'No archived recipes.' : 'No recipes yet. A recipe adds up its ingredients; log it by the gram or by the portion.'}
        </p>
      )}
      {recipes && recipes.length > 0 && (
        <Card className="gap-0 py-0">
          <ul aria-label="Recipes" className="divide-y">
            {recipes.map((recipe) => (
              <li key={recipe.id}>
                <button type="button" className="flex w-full flex-col px-4 py-3 text-left outline-none focus-visible:bg-muted" onClick={() => setEditing(recipe)}>
                  <span className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{recipe.name}</span>
                    {recipe.favourite && <Star className="size-3.5 shrink-0 fill-current text-amber-500" aria-label="Favourite" />}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {[
                      `${recipe.ingredients.length} ${recipe.ingredients.length === 1 ? 'ingredient' : 'ingredients'}`,
                      `${Math.round(recipe.nutrients.kcal ?? 0)} kcal / 100 g`,
                      recipe.portions[0] && `portion ${portionWeight(recipe.portions[0].amount)}`,
                      recipe.uses ? `logged ${recipe.uses}×` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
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

/** Name, ingredients with amounts, cooked weight and portions (both optional), with the result per 100 g and per portion. */
function RecipeEditor(props: { recipe?: Recipe; onDone: () => void }) {
  const { recipe } = props
  const units = useUnits()
  const weightUnit = foodAmountUnit('g', units) // a recipe is weighed in g (or oz)
  const [name, setName] = useState(recipe?.name ?? '')
  const [drafts, setDrafts] = useState(() => recipe?.ingredients.map((item) => draftOf(item)) ?? [])
  const cookedShown = recipe?.cookedWeight ? inputNumber(recipe.cookedWeight / weightUnit.per, weightUnit.per === 1 ? 1 : 2) : ''
  const [cooked, setCooked] = useState(cookedShown)
  const [servings, setServings] = useState(recipe?.servings ? inputNumber(recipe.servings, 2) : '')
  const [favourite, setFavourite] = useState(recipe?.favourite ?? false)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  const cookedTyped = optionalNumber(cooked)
  // g, also when typed in oz; left as shown it keeps the stored weight (no drift from rounding to 0.01 oz)
  const cookedWeight = cookedTyped === null ? null : cooked === cookedShown && recipe?.cookedWeight ? recipe.cookedWeight : cookedTyped * weightUnit.per
  const servingCount = optionalNumber(servings)
  const preview = recipePreview(drafts, cookedWeight && cookedWeight > 0 ? cookedWeight : null, servingCount && servingCount > 0 ? servingCount : null)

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
    if (drafts.some((draft) => !(amountOf(draft) > 0))) return setError('Enter the amount of every ingredient.')
    if (Number.isNaN(cookedWeight) || Number.isNaN(servingCount)) return setError('Cooked weight and portions must be numbers (or empty).')
    const body = { name, cookedWeight, servings: servingCount, favourite, ingredients: drafts.map(itemBody) }
    void run(() => send(recipe ? api.put(`/api/recipes/${recipe.foodId}`, body) : api.post('/api/recipes', body)))
  }

  if (picking)
    return (
      <ItemPicker
        title="Add ingredient"
        check={(food) => (food.source === 'recipe' ? "A recipe can't be an ingredient." : null)}
        onCancel={() => setPicking(false)}
        onAdd={(draft) => (setDrafts([...drafts, draft]), setPicking(false))}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" className="self-start" onClick={props.onDone}>
        <ChevronLeft /> All recipes
      </Button>
      {error && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{recipe ? recipe.name : 'New recipe'}</h2>
          {recipe && recipe.uses > 0 && <p className="text-sm text-muted-foreground">Logged days keep the values they were logged with.</p>}
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={submit} aria-label="Recipe">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Name</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>

            <section aria-label="Ingredients" className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">Ingredients (raw)</h3>
              {drafts.length > 0 && (
                <ul className="flex flex-col divide-y rounded-lg border px-3">
                  {drafts.map((draft) => (
                    <ItemRow
                      key={draft.key}
                      draft={draft}
                      onChange={(changed) => setDrafts(drafts.map((d) => (d.key === changed.key ? changed : d)))}
                      trailing={
                        <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${draft.food.name}`} onClick={() => setDrafts(drafts.filter((d) => d !== draft))}>
                          <X />
                        </Button>
                      }
                    />
                  ))}
                </ul>
              )}
              <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setPicking(true)}>
                <Plus /> Add ingredient
              </Button>
            </section>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">Cooked weight ({weightUnit.label})</span>
                <Input
                  inputMode="decimal"
                  value={cooked}
                  onChange={(e) => setCooked(e.target.value)}
                  placeholder={preview.raw ? `raw ${formatNumber(preview.raw / weightUnit.per, { digits: weightUnit.per === 1 ? 0 : 1 })}` : 'optional'}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">Portions</span>
                <Input inputMode="decimal" value={servings} onChange={(e) => setServings(e.target.value)} placeholder="optional" />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              Weigh the pot after cooking for the cooked weight (water boils off or is soaked up); without it the raw weights are
              added up (ml count as g).
            </p>

            {drafts.length > 0 && (
              <div className="flex flex-col gap-2">
                <NutrientPreview nutrients={preview.per100} label="Per 100 g" />
                <p className="text-center text-xs text-muted-foreground">per 100 g</p>
                {preview.portion && (
                  <>
                    <NutrientPreview nutrients={preview.portion.nutrients} label="Per portion" />
                    <p className="text-center text-xs text-muted-foreground">per portion ({units === 'metric' ? `${formatNumber(preview.portion.amount, { digits: 0 })} g` : formatFoodAmount(preview.portion.amount, 'g', units)})</p>
                  </>
                )}
              </div>
            )}

            <label className="flex items-center justify-between gap-3 text-sm font-medium">
              Favourite
              <Switch checked={favourite} onCheckedChange={setFavourite} aria-label="Favourite" />
            </label>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" className="h-11 flex-1 text-base" disabled={!drafts.length || busy}>
                {recipe ? 'Save' : 'Create recipe'}
              </Button>
              {recipe && !recipe.archived && (
                <Button type="button" variant="outline" size="lg" className="h-11" onClick={() => send(api.put(`/api/recipes/${recipe.foodId}`, { archived: true }))}>
                  <Archive /> Archive
                </Button>
              )}
              {recipe?.archived && (
                <Button type="button" variant="outline" size="lg" className="h-11" onClick={() => send(api.put(`/api/recipes/${recipe.foodId}`, { archived: false }))}>
                  <ArchiveRestore /> Restore
                </Button>
              )}
              {recipe && recipe.uses === 0 && recipe.usedIn === 0 && (
                <Button type="button" variant="destructive" size="lg" className="h-11" onClick={() => send(api.delete(`/api/your-foods/${recipe.foodId}`))}>
                  <Trash2 /> Delete
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
