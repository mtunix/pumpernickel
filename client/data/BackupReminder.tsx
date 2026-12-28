import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { addDays, formatMomentDate } from '../common/dates.ts'
import { ErrorLine } from '../common/ErrorLine.tsx'
import { getPersonal, setPersonal } from '../common/person.ts'
import { useT } from '../i18n/index.ts'
import { BackupMade } from './BackupCard.tsx'
import { useBackup } from './use-backup.ts'

const laterKey = 'backup-later' // no reminder before this day (this device only; the person's own)
const laterDays = 14

/** On Today without a server: that a backup is due (standalone/backup.ts says when), until it is made (then that it is, until closed) or put off. */
export function BackupReminder({ today }: { today: string }) {
  const { common, standalone } = useT()
  const all = standalone.backup
  const t = all.reminder
  const { state, save, busy, saved, error, ready } = useBackup()
  const [later, setLater] = useState(() => getPersonal(laterKey))
  const [closed, setClosed] = useState(false)
  if (closed || (!saved && (!state?.due || (later && today < later)))) return null
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        {!saved && <CardDescription>{state?.madeAt ? t.since(state.newDays, formatMomentDate(state.madeAt)) : t.never(state!.newDays)}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {saved && <BackupMade name={saved} />}
        <div className="flex gap-2">
          <Button className="h-11" disabled={busy || !!saved} onClick={save}>
            {ready ? all.saveFile : all.save}
          </Button>
          <Button
            variant="ghost"
            className="h-11"
            onClick={() => {
              if (saved) return setClosed(true)
              const until = addDays(today, laterDays)
              setPersonal(laterKey, until)
              setLater(until)
            }}
          >
            {saved ? common.close : t.later}
          </Button>
        </div>
        <ErrorLine error={error && all.failed(error)} />
      </CardContent>
    </Card>
  )
}
