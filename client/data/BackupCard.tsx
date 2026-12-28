import { CircleCheck, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { formatMomentDate } from '../common/dates.ts'
import { ErrorLine } from '../common/ErrorLine.tsx'
import { useT } from '../i18n/index.ts'
import { useBackup } from './use-backup.ts'

/** More → Data without a server: saves everything as a file (standalone/backup.ts), and says when that was last done. */
export function BackupCard() {
  const t = useT().standalone.backup
  const { state, save, busy, saved, error, ready } = useBackup()
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {/* (Its line is there before it is known: a button that moves under a finger misses the tap.) */}
        <p className="min-h-5 text-sm">
          {state && (state.madeAt ? t.last(formatMomentDate(state.madeAt)) : t.none)} {state?.madeAt && state.newDays > 0 && t.newDays(state.newDays)}
        </p>
        <Button className="h-11 self-start" disabled={busy} onClick={save}>
          <Save /> {ready ? t.saveFile : t.save}
        </Button>
        {saved && <BackupMade name={saved} />}
        <ErrorLine error={error && t.failed(error)} />
      </CardContent>
    </Card>
  )
}

/** The line after a backup. */
export function BackupMade({ name }: { name: string }) {
  return (
    <p role="status" className="flex items-start gap-1.5 text-sm text-success">
      <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{useT().standalone.backup.saved(name)}</span>
    </p>
  )
}
