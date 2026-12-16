import { ExternalLink } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'

// Where the source lives and where the data comes from. The AGPL asks a server to offer the source to everyone using
// it, and the food and activity data ask to be credited (see NOTICE.md).
export const sourceUrl = __SOURCE_URL__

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

/** More → About: licence, source code, open-source software and the credits for the data. */
export function AboutPage() {
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Pumpernickel</h2>
          <CardDescription>
            A training log and nutrition tracker. It is free software: you can use, study, change and share it under the
            GNU Affero General Public License, version 3 or later. It comes without any warranty, and its energy and
            nutrient figures are estimates, not medical advice.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-2 text-sm">
          <Link href={sourceUrl}>Source code</Link>
          <Link href="https://www.gnu.org/licenses/agpl-3.0.html">Licence: GNU AGPL v3.0</Link>
          <Link href="/third-party-licenses.txt">Open-source software in the app</Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Data sources</h2>
          <CardDescription>
            The food database is downloaded by this server from the sources below; the app doesn't ship it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-4">
            <Source title="Generic foods: BLS 4.0">
              <p>
                Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank.
                Karlsruhe. DOI 10.25826/Data20251217-134202-0.
              </p>
              <p>
                Licensed under CC BY 4.0. Changed: only energy and seven nutrients per 100 g are kept; traces count as 0,
                and missing salt is worked out from sodium. Used when the food country is Germany.
              </p>
              <p className="flex flex-wrap gap-x-4">
                <Link href="https://blsdb.de">blsdb.de</Link>
                <Link href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Link>
              </p>
            </Source>
            <Source title="Generic foods: USDA FoodData Central">
              <p>
                U.S. Department of Agriculture, Agricultural Research Service, Beltsville Human Nutrition Research Center.
                FoodData Central. [Internet]. [cited 2026 Dec 16]. Available from https://fdc.nal.usda.gov/. Datasets: SR
                Legacy (April 2018) and Foundation Foods (October 2026).
              </p>
              <p>
                In the public domain (CC0 1.0). Changed: only energy and seven nutrients per 100 g and the household
                portions are kept; carbohydrate is by difference minus fibre, and salt is worked out from sodium. Used
                when the food country is the United States, the United Kingdom, Ireland, Canada, Australia or New
                Zealand.
              </p>
              <p className="flex flex-wrap gap-x-4">
                <Link href="https://fdc.nal.usda.gov">fdc.nal.usda.gov</Link>
                <Link href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</Link>
              </p>
            </Source>
            <Source title="Products: Open Food Facts">
              <p>
                Contains information from Open Food Facts, which is made available here under the Open Database License
                (ODbL). Product data © the Open Food Facts contributors.
              </p>
              <p className="flex flex-wrap gap-x-4">
                <Link href="https://world.openfoodfacts.org">openfoodfacts.org</Link>
                <Link href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</Link>
              </p>
            </Source>
            <Source title="Activities: Compendium of Physical Activities">
              <p>
                MET values from the 2024 Adult Compendium of Physical Activities, unchanged. Herrmann SD et al. (2024):
                2024 Adult Compendium of Physical Activities: A third update of the energy costs of human activities.
                J Sport Health Sci 13(1):6–12.
              </p>
              <p className="flex flex-wrap gap-x-4">
                <Link href="https://pacompendium.com">pacompendium.com</Link>
                <Link href="https://doi.org/10.1016/j.jshs.2023.10.010">Publication</Link>
              </p>
            </Source>
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
