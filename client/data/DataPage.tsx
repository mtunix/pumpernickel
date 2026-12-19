import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { FoodDatabaseCard } from '../food-data/FoodDatabaseCard.tsx'
import { useT } from '../i18n/index.ts'
import { OntImportCard } from './OntImportCard.tsx'

/**
 * More → Data: download everything, e.g. as an extra backup or for a spreadsheet; import from OpenNutriTracker; which
 * country the food database is for.
 */
export function DataPage() {
  return (
    <div className="flex flex-col gap-4">
      <DownloadCard />
      <OntImportCard />
      <FoodDatabaseCard />
    </div>
  )
}

/** Download everything of the person's (their data only: the server's export is theirs); also on More → Account. */
export function DownloadCard() {
  const t = useT().data.download
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button variant="outline" asChild>
          <a href="/api/export.json" download>
            <Download /> {t.json}
          </a>
        </Button>
        <Button variant="outline" asChild>
          <a href="/api/export.csv" download>
            <Download /> {t.sets}
          </a>
        </Button>
        <Button variant="outline" asChild>
          <a href="/api/export-diary.csv" download>
            <Download /> {t.diary}
          </a>
        </Button>
      </CardContent>
    </Card>
  )
}
