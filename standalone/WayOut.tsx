import { useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorLine } from '../client/common/ErrorLine.tsx'
import type { Backups } from '../client/data/backup.ts'
import { saveFile } from '../client/data/download.ts'
import { handOver } from '../client/data/hand-over.ts'
import { RestoreCard } from '../client/data/RestoreCard.tsx'
import { useT } from '../client/i18n/index.ts'
import { databaseFileOf } from './page-backups.ts'
import { savedDatabase } from './rescue.ts'

type Props = {
  onRestored: () => void
  /** Opens the way to a restore; and the database's file as it is (rescue.ts). */
  rescue: () => Promise<Backups>
  saved?: () => ReturnType<typeof savedDatabase>
}

/**
 * When the database can't be opened (Cover.tsx): its file can be saved as it is, and once it is, a backup restored in
 * its place. Without that copy a restore isn't offered: it can't be taken back.
 */
export function WayOut({ onRestored, rescue, saved = savedDatabase }: Props) {
  const t = useT().standalone.cannotStart
  const [copied, setCopied] = useState('')
  const [error, setError] = useState('')
  const [backups, setBackups] = useState<Backups>()

  async function copy() {
    setError('')
    try {
      const found = await saved()
      if (!found) return setError(t.noCopy)
      const file = databaseFileOf(found.database, 'copy-')
      if ((await handOver(file)) !== 'given') return
      if (found.journal) saveFile(found.journal, `${file.name}-journal`)
      setCopied(file.name)
    } catch (e) {
      return setError(t.copyFailed((e as Error).message))
    }
    if (backups) return
    try {
      const way = await rescue()
      setBackups(way)
    } catch {
      setError(t.held)
    }
  }

  return (
    <>
      <Button variant="outline" className="h-11" onClick={copy}>
        {t.copy}
      </Button>
      {copied ? (
        <p role="status" className="flex items-start gap-1.5 text-sm text-success">
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{t.copied(copied)}</span>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{t.copyHint}</p>
      )}
      <ErrorLine error={error} />
      {backups && (
        <>
          <RestoreCard backups={backups} onRestored={onRestored} />
          <p className="text-sm text-muted-foreground">{t.startEmpty}</p>
        </>
      )}
    </>
  )
}
