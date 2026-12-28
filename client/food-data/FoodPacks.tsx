// The foods of the app without a server (docs/reference/standalone.md, "The foods"): the food country, its generic
// foods, which come by themselves, and its products, downloaded when the person says so. In More → Data and the setup's
// food step, where a server's app shows its food import (FoodDatabaseCard.tsx, FoodImport.tsx).
import { useState } from 'react'
import { CircleAlert, Download, RefreshCw } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import type { FoodPacksStatus, PackWork } from '../../shared/food-data/packs.ts'
import { api } from '../common/api.ts'
import { formatShortDate } from '../common/dates.ts'
import { ErrorLine } from '../common/ErrorLine.tsx'
import { Hint } from '../common/Hint.tsx'
import { usePageData } from '../common/page-data.ts'
import { formatCount, formatNumber, megabytes } from '../common/units.ts'
import type { FoodCountrySetting } from '../diary/diary-types.ts'
import { useT } from '../i18n/index.ts'
import { countryName } from './food-data-text.ts'
import { FoodCountrySelect } from './FoodCountrySelect.tsx'

const url = '/api/foods/packs'
const sources = { bls: 'BLS 4.0', usda: 'USDA FoodData Central', off: 'Open Food Facts' }

/** The packs' state, asked again every second while there is something to wait for. */
export const useFoodPacks = () => usePageData<FoodPacksStatus>(url, { pollMs: ({ running, list }) => (running || list === 'reading' ? 1000 : undefined) })

/** More → Data → Food database, in the app without a server. */
export function FoodPacksCard() {
  const t = useT()
  const packs = useFoodPacks()
  return (
    <Card role="region" aria-label={t.data.foodDatabase.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.data.foodDatabase.title}</h2>
        <CardDescription>{t.standalone.foods.description}</CardDescription>
      </CardHeader>
      <CardContent className="text-sm">
        <FoodPacksPanel packs={packs} />
      </CardContent>
    </Card>
  )
}

/** The food country, what is here of its foods, and the products to download, update or remove. */
export function FoodPacksPanel({ packs }: { packs: ReturnType<typeof useFoodPacks> }) {
  const all = useT()
  const t = all.standalone.foods
  const setting = usePageData<FoodCountrySetting>('/api/foods/country')
  const [asking, setAsking] = useState<{ country?: { code: string; name: string } }>() // before the products go: for a country, or altogether
  const status = packs.data
  if (!status || !setting.data) return packs.failed || setting.failed ? <p className="text-muted-foreground">{all.data.foodDatabase.statusFailed}</p> : null

  const country = countryName(status.country)
  const { generic, products, offer, running, failed } = status
  const send = (change: Promise<FoodPacksStatus>) => packs.save(change, { answer: true })
  const add = () => send(api.post<FoodPacksStatus>(url, {}))

  function pick(code: string) {
    const picked = setting.data!.countries.find((country) => country.code === code)!
    if (products || running?.what === 'products') setAsking({ country: { code, name: countryName(picked) } })
    else void choose(code)
  }
  async function choose(code: string) {
    setAsking(undefined)
    if (await setting.save(api.put<FoodCountrySetting>('/api/foods/country', { code }), { answer: true })) packs.reload()
  }
  function remove() {
    setAsking(undefined)
    void packs.save(api.delete(url))
  }

  return (
    <div className="flex flex-col gap-4">
      <FoodCountrySelect setting={setting.data} onPick={pick} />
      <ErrorLine error={setting.error || packs.error} />
      {asking && (
        <div role="group" aria-label={asking.country ? all.data.foodDatabase.switchGroup : t.remove} className="flex flex-col gap-2 rounded-lg border p-2.5">
          <p>{asking.country ? t.confirmSwitch(asking.country.name, country) : t.confirmRemove(country)}</p>
          <div className="flex gap-2">
            <Button className="h-11" onClick={() => (asking.country ? choose(asking.country.code) : remove())}>
              {asking.country ? all.data.foodDatabase.switch : t.remove}
            </Button>
            <Button variant="ghost" className="h-11" onClick={() => setAsking(undefined)}>
              {all.common.cancel}
            </Button>
          </div>
        </div>
      )}

      <section aria-label={t.generic} className="flex flex-col gap-1">
        <h3 className="font-medium">{t.generic}</h3>
        <p className="text-muted-foreground">
          {generic
            ? t.genericHere(sources[generic.source], formatCount(generic.foods))
            : !status.country.generic
              ? t.noGeneric(country)
              : running?.what === 'generic'
                ? t.genericComing
                : failed?.what === 'generic'
                  ? t.problems[failed.problem]
                  : t.genericComing}
        </p>
      </section>

      <section aria-label={t.products(country)} className="flex flex-col gap-2">
        <h3 className="font-medium">{t.products(country)}</h3>
        {products && <p className="text-muted-foreground">{t.productsHere(formatCount(products.foods), formatShortDate(products.made))}</p>}
        {running && running.what !== 'generic' && <Work work={running} onStop={() => send(api.post<FoodPacksStatus>(`${url}/stop`, {}))} />}
        {failed && failed.what !== 'generic' && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>
              {t.problems[failed.problem]} {products ? t.stillHere : ''}
            </AlertDescription>
          </Alert>
        )}
        {(!running || running.what === 'generic') && (
          <>
            {offer && !products && <p className="text-muted-foreground">{t.offer(formatCount(offer.foods), megabytes(offer.bytes), megabytes(offer.room))}</p>}
            {offer && status.update && <p>{t.newer(formatShortDate(offer.made))}</p>}
            {!offer && !products && (
              <p className="text-muted-foreground">
                {status.list === 'read' ? t.noProducts(country) : status.list === 'reading' ? t.reading : t.problems[status.list]}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {offer && (!products || status.update) && (
                <Button className="h-11" onClick={add}>
                  {failed ? <RefreshCw /> : <Download />}{' '}
                  {failed && failed.what !== 'generic'
                    ? all.standalone.cannotStart.again
                    : status.update
                      ? t.update(megabytes(offer.bytes))
                      : t.download(megabytes(offer.bytes))}
                </Button>
              )}
              {products && (
                <Button variant="outline" className="h-11" onClick={() => setAsking({})}>
                  {t.remove}
                </Button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  )
}

/**
 * The work under way: what it is at (read out; not each per cent), how far, and a way to stop it, away from where the
 * download's button was: a second tap would stop what the first began.
 */
function Work({ work, onStop }: { work: PackWork; onStop: () => void }) {
  const all = useT()
  const t = all.standalone.foods
  const percent = work.total ? Math.min(100, Math.floor((work.done / work.total) * 100)) : null
  return (
    <div role="group" aria-label={t.working} className="flex flex-col gap-2 rounded-lg bg-muted p-2.5">
      <p>
        <span role="status">{work.what === 'removal' ? t.removing : t.steps[work.step]}</span>
        {percent !== null && work.what !== 'removal' ? `: ${formatNumber(percent, { digits: 0 })} %` : '…'}
      </p>
      {percent !== null ? (
        <Progress value={percent} aria-label={t.working} className="h-1.5 bg-primary/15" />
      ) : (
        <div aria-hidden className="h-1.5 animate-pulse rounded-full bg-primary/40 motion-reduce:animate-none" />
      )}
      {work.what === 'products' && (
        <>
          <p className="text-muted-foreground">{t.meanwhile}</p>
          <Button variant="outline" className="h-11 self-end" onClick={onStop}>
            {all.common.cancel}
          </Button>
        </>
      )}
    </div>
  )
}

/** Under a search that found no products: they aren't here, and where to get them. */
export function ProductsNotHere() {
  const t = useT().standalone.foods
  const status = useFoodPacks().data
  if (!status || status.products || !status.offer) return null
  return <Hint>{status.running?.what === 'products' ? t.productsComing : t.notHere(countryName(status.country))}</Hint>
}
