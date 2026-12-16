import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { FoodDatabaseCard } from './FoodDatabaseCard.tsx'
import { OntImportCard } from './OntImportCard.tsx'

/**
 * More → Data: download everything, e.g. as an extra backup or for a spreadsheet; import from OpenNutriTracker; which
 * country the food database is for.
 */
export function DataPage() {
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">Your data</h2>
          <CardDescription>
            Download everything, e.g. as an extra backup or for a spreadsheet. The JSON has every table: training, profile,
            weights, activities, foods and the diary.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a href="/api/export.json" download>
              <Download /> All data (JSON)
            </a>
          </Button>
          <Button variant="outline" asChild>
            <a href="/api/export.csv" download>
              <Download /> Logged sets (CSV)
            </a>
          </Button>
          <Button variant="outline" asChild>
            <a href="/api/export-diary.csv" download>
              <Download /> Food diary (CSV)
            </a>
          </Button>
        </CardContent>
      </Card>
      <OntImportCard />
      <FoodDatabaseCard />
    </div>
  )
}
