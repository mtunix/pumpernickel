import { Fragment, useRef, useState } from 'react'
import { History } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { personReplaced } from '../accounts/account.ts'
import { ConfirmDialog } from '../common/ConfirmDialog.tsx'
import { formatMoment, formatShortDate } from '../common/dates.ts'
import { ErrorLine } from '../common/ErrorLine.tsx'
import { formatCount, megabytes } from '../common/units.ts'
import { countryName } from '../food-data/food-data-text.ts'
import { useT } from '../i18n/index.ts'
import { type Backups, type Contents, getBackups, type Preview, type Refusal } from './backup.ts'

/**
 * Without a server: brings a backup file back (More → Data, the setup, and when the app can't start). Chosen, it is
 * checked and shown next to what is here; only then can it take its place. backups, onRestored: for the app that can't
 * start (standalone/WayOut.tsx).
 */
export function RestoreCard({ backups = getBackups()!, onRestored = personReplaced }: { backups?: Backups; onRestored?: () => unknown }) {
  const [file, setFile] = useState<File>()
  const latest = useRef<File>(undefined) // the file chosen last: a slower answer for the one before is dropped
  const [preview, setPreview] = useState<Preview>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'reading' | 'restoring'>()
  const t = useT().standalone.backup.restore
  function refusal(answer: Refusal) {
    if (answer.refused === 'people') return t.refused.people(answer.people)
    if (answer.refused === 'noRoom') return t.refused.noRoom(megabytes(answer.bytes))
    return t.refused[answer.refused]
  }

  async function choose(chosen: File | undefined) {
    setFile(chosen)
    latest.current = chosen
    setPreview(undefined)
    setError('')
    setBusy(chosen && 'reading')
    if (!chosen) return
    let [found, wrong]: [Preview | undefined, string] = [undefined, '']
    try {
      const answer = await backups.look(chosen)
      if ('refused' in answer) wrong = refusal(answer)
      else found = answer
    } catch (e) {
      wrong = t.unreadable((e as Error).message)
    }
    if (latest.current !== chosen) return
    setPreview(found)
    setError(wrong)
    setBusy(undefined)
  }

  async function restore() {
    setBusy('restoring')
    setError('')
    try {
      const refused = await backups.restore(file!)
      if (refused) setError(refusal(refused))
      else await onRestored()
    } catch (e) {
      setError(t.failed((e as Error).message))
    } finally {
      setBusy(undefined)
    }
  }

  const { file: inFile, here } = preview ?? {}
  // What was logged here after the file's last day: gone with a restore.
  const lost = inFile && here?.to && (!inFile.to || here.to > inFile.to) ? here.to : undefined
  // Another food country: what picking it does (food-data/FoodPacks.tsx).
  const otherFoods = inFile?.foodCountry && here?.foodCountry && inFile.foodCountry.code !== here.foodCountry.code
  const button = (onClick?: () => void) => (
    <Button className="h-11 self-start" disabled={!!busy} onClick={onClick}>
      <History /> {t.restore}
    </Button>
  )
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{t.file}</span>
          {/* (Any file: phones don't know a .db and would grey it out.) */}
          <input
            type="file"
            disabled={busy === 'restoring'}
            className="text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm"
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </label>
        {busy && (
          <p role="status" className="text-sm text-muted-foreground">
            {t[busy]}
          </p>
        )}
        <ErrorLine error={error} />
        {inFile && (
          <>
            <dl className="flex flex-col gap-3 text-sm">
              <Holds title={t.inFile} contents={inFile} made />
              {here && <Holds title={t.here} contents={here} />}
            </dl>
            {preview?.fromServer && <p className="text-sm">{t.fromServer}</p>}
            {otherFoods && <p className="text-sm">{t.otherFoods(countryName(inFile.foodCountry!), countryName(here!.foodCountry!))}</p>}
            {lost && <p className="text-sm">{inFile.to ? t.newerHere(day(inFile.to)) : t.nothingInFile}</p>}
            {here && here.days === 0 ? (
              button(restore)
            ) : (
              <ConfirmDialog title={t.confirmTitle} text={t.confirmText} confirm={t.restore} destructive onConfirm={restore}>
                {button()}
              </ConfirmDialog>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

const day = (date: string) => formatShortDate(date)

/** What a database holds, on a few lines. made: with when the file was made. */
function Holds({ title, contents, made }: { title: string; contents: Contents; made?: boolean }) {
  const t = useT().standalone.backup.restore
  const { from, to, days, sets, entries, weighIns, madeAt } = contents
  const counted = [
    t.days(days, formatCount(days)),
    t.sets(sets, formatCount(sets)),
    t.entries(entries, formatCount(entries)),
    t.weighIns(weighIns, formatCount(weighIns)),
  ]
  return (
    <div className="rounded-lg bg-muted p-3">
      <dt className="font-medium">{title}</dt>
      {days === 0 ? (
        <dd>{t.nothing}</dd>
      ) : (
        <>
          <dd>{from === to ? day(from!) : `${day(from!)} – ${day(to!)}`}</dd>
          <dd className="text-muted-foreground">
            {counted.map((what, i) => (
              <Fragment key={i}>
                {i > 0 && ' · '}
                <span className="whitespace-nowrap">{what}</span>
              </Fragment>
            ))}
          </dd>
        </>
      )}
      {made && madeAt && <dd className="text-muted-foreground">{t.madeAt(formatMoment(madeAt))}</dd>}
    </div>
  )
}
