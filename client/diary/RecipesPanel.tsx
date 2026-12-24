import { useEffect, useState } from 'react'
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
import type { FoodNutrients, Recipe } from './diary-types.ts'
import { ArchivedToggle } from '../common/ArchivedToggle.tsx'
import { useT } from '../i18n/index.ts'
import { amountOf, amountProblem, draftOf, draftTotals, itemBody, ItemPicker, ItemRow, type ItemDraft } from './ItemRows.tsx'
import { foodAmountUnit, formatFoodAmount, formatKcal, formatNumber, inputNumber, parseNumber, type UnitSystem, useUnits } from '../common/units.ts'

/** "500" → 500, "" → null (not given), anything else → NaN. */
const optionalNumber = (text: string) => (text.trim() === '' ? null : parseNumber(text))

/** As the server works it out (server/diary/recipe-nutrients.ts): per 100 g of the cooked (or raw) weight, one portion. */
export function recipePreview(drafts: ItemDraft[], cookedWeight: number | null, servings: number | null) {
  const raw = drafts.reduce((total, draft) => total + (amountOf(draft) || 0), 0)
  const weight = cookedWeight ?? raw
  const totals = draftTotals(drafts)
  const scaled = (factor: number) =>
    Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, value === null ? null : value * factor])) as FoodNutrients
  return {
    raw,
    weight,
    per100: scaled(weight > 0 ? 100 / weight : 0),
    portion: servings ? { amount: weight / servings, nutrients: scaled(1 / servings) } : null,
  }
}

/** A portion's weight: whole grams, "250 g" (oz to 2 decimals with imperial). */
const portionWeight = (grams: number, units: UnitSystem) =>
  units === 'metric' ? `${formatNumber(grams, { digits: 0 })} g` : formatFoodAmount(grams, 'g', units)

/** More → Foods → Recipes: the list (active / archived) and the editor. openId opens that recipe straight away. */
export function RecipesPanel(props: { openId?: number }) {
  const t = useT()
  const [archived, setArchived] = useState(false)
  const [editing, setEditing] = useState<Recipe | 'new'>()
  const units = useUnits()

  const list = usePageData<Recipe[]>(`/api/recipes${archived ? '?archived=1' : ''}`, { keep: true })
  const recipes = list.data
  // The recipe asked to open, once it is loaded (not again when it is read again after a sync).
  const opened = usePageData<Recipe>(props.openId ? `/api/recipes/${props.openId}` : null)
  useEffect(() => {
    if (opened.data) setEditing(opened.data)
  }, [props.openId, opened.data !== undefined])

  if (editing)
    return (
      <RecipeEditor
        key={editing === 'new' ? 'new' : editing.foodId}
        recipe={editing === 'new' ? undefined : editing}
        onDone={() => (setEditing(undefined), list.reload())}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <ArchivedToggle value={archived} onChange={setArchived} />
        <Button size="lg" className="h-10" onClick={() => setEditing('new')}>
          <Plus /> {t.foods.recipes.newRecipe}
        </Button>
      </div>
      {recipes && recipes.length === 0 && <p className="text-sm text-muted-foreground">{archived ? t.foods.recipes.noArchived : t.foods.recipes.empty}</p>}
      {recipes && recipes.length > 0 && (
        <Card className="gap-0 py-0">
          <ul aria-label={t.foods.recipes.list} className="divide-y">
            {recipes.map((recipe) => (
              <li key={recipe.id}>
                <button
                  type="button"
                  className="flex w-full flex-col px-4 py-3 text-left outline-none focus-visible:bg-muted"
                  onClick={() => setEditing(recipe)}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{recipe.name}</span>
                    {recipe.favourite && <Star className="size-3.5 shrink-0 fill-current text-amber-500" aria-label={t.foods.favourite} />}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {[
                      t.foods.recipes.ingredientCount(recipe.ingredients.length),
                      t.foods.kcalPer100(formatKcal(recipe.nutrients.kcal ?? 0), 'g'),
                      recipe.portions[0] && t.foods.recipes.portion(portionWeight(recipe.portions[0].amount, units)),
                      recipe.uses ? t.foods.logged(recipe.uses) : null,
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
  const t = useT()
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
    const problem = amountProblem(drafts, t.foods.recipes.enterEveryAmount)
    if (problem) return setError(problem)
    if (Number.isNaN(cookedWeight) || Number.isNaN(servingCount)) return setError(t.foods.recipes.numbersOrEmpty)
    const body = { name, cookedWeight, servings: servingCount, favourite, ingredients: drafts.map(itemBody) }
    void run(() => send(recipe ? api.put(`/api/recipes/${recipe.foodId}`, body) : api.post('/api/recipes', body)))
  }

  if (picking)
    return (
      <ItemPicker
        title={t.foods.recipes.addIngredient}
        check={(food) => (food.source === 'recipe' ? t.foods.recipes.noRecipeInRecipe : null)}
        onCancel={() => setPicking(false)}
        onAdd={(draft) => (setDrafts([...drafts, draft]), setPicking(false))}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" className="self-start" onClick={props.onDone}>
        <ChevronLeft /> {t.foods.recipes.allRecipes}
      </Button>
      {error && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{recipe ? recipe.name : t.foods.recipes.newRecipe}</h2>
          {recipe && recipe.uses > 0 && <p className="text-sm text-muted-foreground">{t.foods.recipes.loggedKeep}</p>}
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={submit} aria-label={t.foods.recipes.form}>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{t.common.name}</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>

            <section aria-label={t.foods.recipes.ingredients} className="flex flex-col gap-2">
              <h3 className="text-sm font-medium">{t.foods.recipes.ingredientsRaw}</h3>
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
                <Plus /> {t.foods.recipes.addIngredient}
              </Button>
            </section>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{t.foods.recipes.cookedWeight(weightUnit.label)}</span>
                <Input
                  inputMode="decimal"
                  value={cooked}
                  onChange={(e) => setCooked(e.target.value)}
                  placeholder={
                    preview.raw ? t.foods.recipes.raw(formatNumber(preview.raw / weightUnit.per, { digits: weightUnit.per === 1 ? 0 : 1 })) : t.common.optional
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{t.foods.recipes.portions}</span>
                <Input inputMode="decimal" value={servings} onChange={(e) => setServings(e.target.value)} placeholder={t.common.optional} />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">{t.foods.recipes.weighHint}</p>

            {drafts.length > 0 && (
              <div className="flex flex-col gap-2">
                <NutrientPreview nutrients={preview.per100} label={t.foods.recipes.per100Label} />
                <p className="text-center text-xs text-muted-foreground">{t.foods.recipes.per100}</p>
                {preview.portion && (
                  <>
                    <NutrientPreview nutrients={preview.portion.nutrients} label={t.foods.recipes.perPortionLabel} />
                    <p className="text-center text-xs text-muted-foreground">{t.foods.recipes.perPortion(portionWeight(preview.portion.amount, units))}</p>
                  </>
                )}
              </div>
            )}

            <label className="flex items-center justify-between gap-3 text-sm font-medium">
              {t.foods.favourite}
              <Switch checked={favourite} onCheckedChange={setFavourite} aria-label={t.foods.favourite} />
            </label>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="lg" className="h-11 flex-1 text-base" disabled={!drafts.length || busy}>
                {recipe ? t.common.save : t.foods.recipes.create}
              </Button>
              {recipe && !recipe.archived && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="h-11"
                  onClick={() => send(api.put(`/api/recipes/${recipe.foodId}`, { archived: true }))}
                >
                  <Archive /> {t.common.archive}
                </Button>
              )}
              {recipe?.archived && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="h-11"
                  onClick={() => send(api.put(`/api/recipes/${recipe.foodId}`, { archived: false }))}
                >
                  <ArchiveRestore /> {t.foods.restore}
                </Button>
              )}
              {recipe && recipe.uses === 0 && recipe.usedIn === 0 && (
                <Button type="button" variant="destructive" size="lg" className="h-11" onClick={() => send(api.delete(`/api/your-foods/${recipe.foodId}`))}>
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
