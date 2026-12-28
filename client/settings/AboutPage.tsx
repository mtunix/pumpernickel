import { ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { useT } from '../i18n/index.ts'
import { json, send } from '../offline/http.ts'
import { fileUrl } from '../common/base.ts'
import { standalone } from '../common/standalone.ts'

// Where the source lives and where the data comes from. The AGPL asks a server to offer the source to everyone using
// it, and the food and activity data ask to be credited (see NOTICE.md).
export const sourceUrl = __SOURCE_URL__

// The version comes from the server (GET /api/health, server/platform/version.ts). The service worker never keeps that
// answer (a health check has to be live), so offline there is none: then the page shows the last version seen, kept
// here, or no version at all if it never saw one. Not an error either way. It is fetched with send() rather than
// api.get, as whether this one answer arrives says nothing about the data shown (api.get sets the sync status from it).
const versionKey = 'appVersion'

function rememberedVersion() {
  try {
    return localStorage.getItem(versionKey)
  } catch {
    return null // storage blocked
  }
}

function useAppVersion() {
  const [version, setVersion] = useState(rememberedVersion)
  useEffect(() => {
    let shown = true
    void (async () => {
      try {
        const { version } = await json<{ version?: unknown }>(await send('GET', '/api/health'))
        if (typeof version !== 'string' || !version) return // a server from before versions: keep what is known
        try {
          localStorage.setItem(versionKey, version)
        } catch {
          // storage blocked: kept for this page only
        }
        if (shown) setVersion(version)
      } catch {
        // offline: the remembered version, if any
      }
    })()
    return () => {
      shown = false
    }
  }, [])
  return version
}

function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
      {children}
      <ExternalLink className="size-3.5" aria-hidden />
    </a>
  )
}

function Source({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-1">
      <h3 className="font-medium">{title}</h3>
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">{children}</div>
    </li>
  )
}

/** More → About: version, licence, source code, open-source software and the credits for the data. */
export function AboutPage() {
  const all = useT()
  const t = all.about
  const s = t.sources
  const version = useAppVersion()
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <img src={fileUrl('icons/icon.svg')} alt="" className="size-14 shrink-0" />
            <div>
              <h2 className="font-heading text-base font-semibold">Pumpernickel</h2>
              {version && <p className="text-sm text-muted-foreground">{t.version(version)}</p>}
            </div>
          </div>
          <CardDescription>{t.description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-2 text-sm">
          <Link href={sourceUrl}>{t.sourceCode}</Link>
          <Link href="https://www.gnu.org/licenses/agpl-3.0.html">{t.licence}</Link>
          <Link href={fileUrl('third-party-licenses.txt')}>{t.thirdParty}</Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{s.title}</h2>
          <CardDescription>{standalone ? s.descriptionOnDevice : s.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-4">
            <Source title={s.genericFoods('BLS 4.0')}>
              <p>
                Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI
                10.25826/Data20251217-134202-0.
              </p>
              <p>{s.bls}</p>
              <p className="flex flex-wrap gap-x-4">
                <Link href="https://blsdb.de">blsdb.de</Link>
                <Link href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Link>
              </p>
            </Source>
            <Source title={s.genericFoods('USDA FoodData Central')}>
              <p>
                U.S. Department of Agriculture, Agricultural Research Service, Beltsville Human Nutrition Research Center. FoodData Central. [Internet]. [cited
                2026 Dec 16]. Available from https://fdc.nal.usda.gov/. Datasets: SR Legacy (April 2018) and Foundation Foods (October 2026).
              </p>
              <p>{s.usda}</p>
              <p className="flex flex-wrap gap-x-4">
                <Link href="https://fdc.nal.usda.gov">fdc.nal.usda.gov</Link>
                <Link href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</Link>
              </p>
            </Source>
            <Source title={s.products('Open Food Facts')}>
              <p>
                {s.off} {standalone && all.standalone.packs}
              </p>
              <p className="flex flex-wrap gap-x-4">
                <Link href="https://world.openfoodfacts.org">openfoodfacts.org</Link>
                <Link href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</Link>
                {standalone && <Link href={fileUrl('foods/README.txt')}>{all.standalone.packFiles}</Link>}
              </p>
            </Source>
            <Source title={s.activities('Compendium of Physical Activities')}>
              <p>
                {s.compendium} Herrmann SD et al. (2024): 2024 Adult Compendium of Physical Activities: A third update of the energy costs of human activities.
                J Sport Health Sci 13(1):6–12.
              </p>
              <p className="flex flex-wrap gap-x-4">
                <Link href="https://pacompendium.com">pacompendium.com</Link>
                <Link href="https://doi.org/10.1016/j.jshs.2023.10.010">{s.publication}</Link>
              </p>
            </Source>
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
