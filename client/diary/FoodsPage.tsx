import { useState } from 'react'
import { Archive, ArchiveRestore, ChevronLeft, CircleAlert, Plus, Search, Star, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api } from '../common/api.ts'
import { useOpened } from '../common/opened.ts'
import { usePageData } from '../common/page-data.ts'
import { ArchivedToggle } from '../common/ArchivedToggle.tsx'
import { CombosPanel } from './CombosPanel.tsx'
import type { FoodInput, YourFood } from './diary-types.ts'
import { FoodForm } from './FoodForm.tsx'
import { useDebounced } from '../common/use-debounced.ts'
import { useT } from '../i18n/index.ts'
import { RecipesPanel } from './RecipesPanel.tsx'
import { foodsTabNames, type FoodsTab } from '../app/router.ts'
import { formatKcal } from '../common/units.ts'

/** What a copy was copied from, by its reference id ("bls:…", "usda:…", "off:…"). */
const copyOf = (refId?: string) => (refId?.startsWith('bls:') ? 'bls' : refId?.startsWith('usda:') ? 'usda' : 'product')

/** More → Foods: tabs for your foods, recipes and combos. The tab is `tab` with `onTabChange` (the app keeps it in the URL), else its own. */
export function FoodsPage(props: { tab?: FoodsTab; onTabChange?: (tab: FoodsTab) => void }) {
  const t = useT()
  const [ownTab, setOwnTab] = useState<FoodsTab>('foods')
  const tab = props.tab ?? ownTab
  const setTab = props.onTabChange ?? setOwnTab
  const [recipeId, setRecipeId] = useState<number>()
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => {
        const next = foodsTabNames.find((name) => name === value)
        if (next) {
          setTab(next)
          setRecipeId(undefined)
        }
      }}
    >
      <TabsList className="w-full">
        <TabsTrigger value="foods">{t.foods.tabs.foods}</TabsTrigger>
        <TabsTrigger value="recipes">{t.foods.tabs.recipes}</TabsTrigger>
        <TabsTrigger value="combos">{t.foods.tabs.combos}</TabsTrigger>
      </TabsList>
      <TabsContent value="foods">
        <YourFoodsPanel onOpenRecipe={(id) => (setRecipeId(id), setTab('recipes'))} />
      </TabsContent>
      <TabsContent value="recipes">
        <RecipesPanel openId={recipeId} />
      </TabsContent>
      <TabsContent value="combos">
        <CombosPanel />
      </TabsContent>
    </Tabs>
  )
}

/** Your own foods, your copies of reference foods and your recipes; edit, favourite, archive, restore. */
function YourFoodsPanel(props: { onOpenRecipe: (id: number) => void }) {
  const t = useT()
  const [query, setQuery] = useState('')
  const [archived, setArchived] = useState(false)
  const [editing, edit, close] = useOpened<YourFood | 'new'>()
  const [error, setError] = useState('')
  const search = useDebounced(query)

  // Searched as you type: the list shown stays until the next one is there, and only the latest answer shows.
  const list = usePageData<YourFood[]>(`/api/your-foods?q=${encodeURIComponent(search)}${archived ? '&archived=1' : ''}`, { keep: true })
  const foods = list.data

  async function save(request: Promise<unknown>) {
    try {
      await request
      setError('')
      close()
      list.reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const errorAlert = error && (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  )

  if (editing) {
    const food = editing === 'new' ? undefined : editing
    return (
      <div className="flex flex-col gap-4">
        <Button variant="ghost" className="self-start" onClick={() => (close(), setError(''))}>
          <ChevronLeft /> {t.foods.yours.allFoods}
        </Button>
        {errorAlert}
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-semibold">{food ? food.name : t.foods.yours.newFood}</h2>
            {food?.kind === 'copy' && <p className="text-sm text-muted-foreground">{t.foods.yours.copyNote(t.foods.yours.copyOf[copyOf(food.refId)])}</p>}
          </CardHeader>
          <CardContent>
            <FoodForm
              initial={food}
              submitLabel={food ? t.common.save : t.foods.yours.create}
              onSubmit={(input: FoodInput) => save(food ? api.put(`/api/your-foods/${food.foodId}`, input) : api.post('/api/your-foods', input))}
            >
              {food && !food.archived && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="h-11"
                  onClick={() => save(api.put(`/api/your-foods/${food.foodId}`, { archived: true }))}
                >
                  <Archive /> {t.common.archive}
                </Button>
              )}
              {food?.archived && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="h-11"
                  onClick={() => save(api.put(`/api/your-foods/${food.foodId}`, { archived: false }))}
                >
                  <ArchiveRestore /> {t.foods.restore}
                </Button>
              )}
              {food && food.uses === 0 && food.usedIn === 0 && (
                <Button type="button" variant="destructive" size="lg" className="h-11" onClick={() => save(api.delete(`/api/your-foods/${food.foodId}`))}>
                  <Trash2 /> {t.common.delete}
                </Button>
              )}
            </FoodForm>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {errorAlert}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label={t.foods.yours.search}
            placeholder={t.foods.yours.searchHint}
            className="h-10 bg-background pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Button size="lg" className="h-10" onClick={() => edit('new')}>
          <Plus /> {t.foods.yours.newFood}
        </Button>
      </div>
      <ArchivedToggle value={archived} onChange={setArchived} />
      {foods && foods.length === 0 && (
        <p className="text-sm text-muted-foreground">{archived ? t.foods.yours.noArchived : query ? t.foods.yours.nothingFound : t.foods.yours.empty}</p>
      )}
      {foods && foods.length > 0 && (
        <Card className="gap-0 py-0">
          <ul aria-label={t.foods.yours.list} className="divide-y">
            {foods.map((food) => (
              <li key={food.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none focus-visible:bg-muted"
                  onClick={() => (food.kind === 'recipe' ? props.onOpenRecipe(food.foodId) : edit(food))}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-1.5 font-medium">
                      <span className="truncate">{food.name}</span>
                      {food.favourite && <Star className="size-3.5 shrink-0 fill-current text-amber-500" aria-label={t.foods.favourite} />}
                    </span>
                    <span className="truncate text-sm text-muted-foreground">
                      {[
                        food.brand,
                        t.foods.kcalPer100(formatKcal(food.nutrients.kcal ?? 0), food.unit),
                        food.uses ? t.foods.logged(food.uses) : null,
                        food.usedIn ? t.foods.yours.usedIn(food.usedIn) : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <Badge variant="secondary">{t.foods.kinds[food.kind]}</Badge>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
