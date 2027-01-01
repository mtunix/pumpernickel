import { useEffect, useState } from 'react'
import { Plus, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useOpened } from '../common/opened.ts'
import { usePageData } from '../common/page-data.ts'
import { NutrientPreview } from './AmountStep.tsx'
import type { FoodNutrients, Recipe } from './diary-types.ts'
import { ArchivedToggle } from '../common/ArchivedToggle.tsx'
import { useT } from '../i18n/index.ts'
import { amountOf, draftTotals, itemBody, type ItemDraft } from './ItemRows.tsx'
import { ItemsEditor } from './ItemsEditor.tsx'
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
  const [editing, edit, close] = useOpened<Recipe | 'new'>()
  const units = useUnits()

  const list = usePageData<Recipe[]>(`/api/recipes${archived ? '?archived=1' : ''}`, { keep: true })
  const recipes = list.data
  // The recipe asked to open, once it is loaded (not again when it is read again after a sync).
  const opened = usePageData<Recipe>(props.openId ? `/api/recipes/${props.openId}` : null)
  useEffect(() => {
    if (opened.data) edit(opened.data)
  }, [props.openId, opened.data !== undefined])

  if (editing)
    return (
      <RecipeEditor key={editing === 'new' ? 'new' : editing.foodId} recipe={editing === 'new' ? undefined : editing} onDone={() => (close(), list.reload())} />
    )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <ArchivedToggle value={archived} onChange={setArchived} />
        <Button size="lg" className="h-10" onClick={() => edit('new')}>
          <Plus /> {t.foods.recipes.newRecipe}
        </Button>
      </div>
      {recipes && recipes.length === 0 && <p className="text-sm text-muted-foreground">{archived ? t.foods.recipes.noArchived : t.foods.recipes.empty}</p>}
      {recipes && recipes.length > 0 && (
        <Card className="gap-0 py-0">
          <ul aria-label={t.foods.recipes.list} className="divide-y">
            {recipes.map((recipe) => (
              <li key={recipe.id}>
                <button type="button" className="flex w-full flex-col px-4 py-3 text-left outline-none focus-visible:bg-muted" onClick={() => edit(recipe)}>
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

/** A recipe's editor: its ingredients, the cooked weight and portions (both optional), with the result per 100 g and per portion. */
function RecipeEditor(props: { recipe?: Recipe; onDone: () => void }) {
  const { recipe } = props
  const t = useT()
  const units = useUnits()
  const weightUnit = foodAmountUnit('g', units) // a recipe is weighed in g (or oz)
  const cookedShown = recipe?.cookedWeight ? inputNumber(recipe.cookedWeight / weightUnit.per, weightUnit.per === 1 ? 1 : 2) : ''
  const [cooked, setCooked] = useState(cookedShown)
  const [servings, setServings] = useState(recipe?.servings ? inputNumber(recipe.servings, 2) : '')

  const cookedTyped = optionalNumber(cooked)
  // g, also when typed in oz; left as shown it keeps the stored weight (no drift from rounding to 0.01 oz)
  const cookedWeight = cookedTyped === null ? null : cooked === cookedShown && recipe?.cookedWeight ? recipe.cookedWeight : cookedTyped * weightUnit.per
  const servingCount = optionalNumber(servings)

  return (
    <ItemsEditor
      saved={
        recipe && {
          ...recipe,
          items: recipe.ingredients,
          url: `/api/recipes/${recipe.foodId}`,
          deleteUrl: recipe.uses === 0 && recipe.usedIn === 0 ? `/api/your-foods/${recipe.foodId}` : undefined,
        }
      }
      url="/api/recipes"
      texts={{
        new: t.foods.recipes.newRecipe,
        all: t.foods.recipes.allRecipes,
        form: t.foods.recipes.form,
        items: t.foods.recipes.ingredients,
        itemsTitle: t.foods.recipes.ingredientsRaw,
        add: t.foods.recipes.addIngredient,
        enterEveryAmount: t.foods.recipes.enterEveryAmount,
        create: t.foods.recipes.create,
      }}
      note={recipe && recipe.uses > 0 ? t.foods.recipes.loggedKeep : undefined}
      check={(food) => (food.source === 'recipe' ? t.foods.recipes.noRecipeInRecipe : null)}
      body={(drafts) =>
        Number.isNaN(cookedWeight) || Number.isNaN(servingCount)
          ? t.foods.recipes.numbersOrEmpty
          : { cookedWeight, servings: servingCount, ingredients: drafts.map(itemBody) }
      }
      onDone={props.onDone}
    >
      {(drafts) => {
        const preview = recipePreview(drafts, cookedWeight && cookedWeight > 0 ? cookedWeight : null, servingCount && servingCount > 0 ? servingCount : null)
        return (
          <>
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
          </>
        )
      }}
    </ItemsEditor>
  )
}
