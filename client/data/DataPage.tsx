import { useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { ErrorLine } from '../common/ErrorLine.tsx'
import { standalone } from '../common/standalone.ts'
import { FoodPacksCard } from '../food-data/FoodPacks.tsx'
import { FoodDatabaseCard } from '../food-data/FoodDatabaseCard.tsx'
import { useT } from '../i18n/index.ts'
import { BackupCard } from './BackupCard.tsx'
import { DeviceCard } from './DeviceCard.tsx'
import { saveAnswer } from './download.ts'
import { OntImportCard } from './OntImportCard.tsx'
import { RestoreCard } from './RestoreCard.tsx'

/**
 * More → Data: download everything, e.g. as an extra backup or for a spreadsheet; import from OpenNutriTracker; which
 * country the food database is for. Without a server neither import is there (standalone/app.ts): first where the data is
 * and how the browser keeps it, then the backup file and the way back from it.
 */
export function DataPage() {
  return (
    <div className="flex flex-col gap-4">
      {standalone && <DeviceCard />}
      {standalone && <BackupCard />}
      {standalone && <RestoreCard />}
      <DownloadCard />
      {!standalone && <OntImportCard />}
      {standalone ? <FoodPacksCard /> : <FoodDatabaseCard />}
    </div>
  )
}

/** Download everything of the person's (their data only: the server's export is theirs); also on More → Account. */
export function DownloadCard() {
  const all = useT()
  const t = all.data.download
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{standalone ? all.standalone.downloads : t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <DownloadLink url="/api/export.json">{t.json}</DownloadLink>
        <DownloadLink url="/api/export.csv">{t.sets}</DownloadLink>
        <DownloadLink url="/api/export-diary.csv">{t.diary}</DownloadLink>
      </CardContent>
    </Card>
  )
}

/** A link the browser downloads from the server; without one, the app makes the file itself (download.ts). */
function DownloadLink({ url, children }: { url: string; children: React.ReactNode }) {
  const [error, setError] = useState('')
  async function save(event: React.MouseEvent) {
    event.preventDefault()
    setError('')
    try {
      await saveAnswer(url)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <>
      <Button variant="outline" asChild>
        <a href={url} download onClick={standalone ? save : undefined}>
          <Download /> {children}
        </a>
      </Button>
      <ErrorLine error={error} />
    </>
  )
}
