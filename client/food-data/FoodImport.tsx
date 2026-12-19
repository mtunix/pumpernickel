// The food import run by the server (GET/POST /api/foods/import, server/food-data/import-runner.ts): its state, asked
// again every 2 s while it runs, and what More → Data → Food database and the setup's food step show of it.
import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleAlert, RefreshCw } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { api } from '../common/api.ts'
import type { FoodImportStatus } from '../diary/diary-types.ts'
import { getLocale, getT, useT } from '../i18n/index.ts'
import { HttpError } from '../offline/http.ts'
import { formatCount, formatNumber } from '../common/units.ts'
import { languageOf } from '../../shared/locale.ts'

export const importPollMs = 2000

/** "the United Kingdom" → "United Kingdom", for the list. */
const listName = (name: string) => name.replace(/^the /, '')

const regionNames = new Map<string, Intl.DisplayNames>()

/**
 * A food country's name in the language shown. English: the server's name (server/food-data/countries.ts), which reads
 * after "for" ("the United Kingdom"). Other languages: Intl's name for the ISO code ("Frankreich"), in a sentence
 * with the article it needs ("die Schweiz", from the texts). list: for the picker, without an article, capitalised.
 */
export function countryName(country: { code: string; name: string }, list = false) {
  const locale = getLocale()
  if (languageOf(locale) === 'en') {
    const name = list ? listName(country.name) : country.name
    return list ? name.charAt(0).toUpperCase() + name.slice(1) : name
  }
  let names = regionNames.get(locale)
  if (!names) {
    names = new Intl.DisplayNames(locale, { type: 'region', fallback: 'none' })
    regionNames.set(locale, names)
  }
  const plain = names.of(country.code) ?? country.name
  return list ? plain : (getT().data.foodDatabase.countryInSentence(country.code) ?? plain)
}

/**
 * The server's food import: status (undefined until loaded), start() (POST; a 409 means one runs already, so it just
 * shows that one). onFinished: called when a running import ends (the food database status has changed).
 */
export function useFoodImport(onFinished?: () => void) {
  const [status, setStatus] = useState<FoodImportStatus>()
  const [retries, setRetries] = useState(0) // a poll that failed (no connection) is tried again
  const [startError, setStartError] = useState('')
  const alive = useRef(true)
  const last = useRef<FoodImportStatus>(undefined)
  const finished = useRef(onFinished)
  finished.current = onFinished

  const show = useCallback((loaded: FoodImportStatus) => {
    if (last.current?.state === 'running' && loaded.state !== 'running') finished.current?.()
    last.current = loaded
    setStatus(loaded)
  }, [])

  const load = useCallback(async () => {
    try {
      const loaded = await api.get<FoodImportStatus>('/api/foods/import')
      if (alive.current) show(loaded)
    } catch {
      if (alive.current) setRetries((n) => n + 1)
    }
  }, [show])

  useEffect(() => {
    alive.current = true
    void load()
    return () => {
      alive.current = false
    }
  }, [load])

  useEffect(() => {
    if (status?.state !== 'running') return
    const timer = setTimeout(() => void load(), importPollMs)
    return () => clearTimeout(timer)
  }, [status, retries, load])

  async function start(trigger: 'manual' | 'country' = 'manual') {
    setStartError('')
    try {
      const started = await api.post<FoodImportStatus>('/api/foods/import', { trigger })
      if (alive.current) show(started)
    } catch (error) {
      if (!alive.current) return
      if (error instanceof HttpError && error.status === 409)
        await load() // running already: show that one
      else setStartError((error as Error).message)
    }
  }

  return { status, start, startError }
}

export type FoodImport = ReturnType<typeof useFoodImport>

/** A running import: the country, the stage, a bar while the OFF export is read (when its size is known), products kept. */
export function FoodImportProgress({ status }: { status: FoodImportStatus }) {
  const percent =
    status.stage === 'off' && status.bytes !== undefined && status.totalBytes ? Math.min(100, Math.floor((status.bytes / status.totalBytes) * 100)) : null
  const text = useT().data.foodImport
  const stage = status.stage ? text.stages[status.stage] : text.starting
  return (
    <div role="status" aria-label={text.label} className="flex flex-col gap-1.5 rounded-lg bg-muted p-2.5 text-sm">
      <p className="font-medium">{text.running(status.country && countryName(status.country))}</p>
      <p className="text-muted-foreground">
        {stage}
        {percent !== null ? `: ${formatNumber(percent, { digits: 0 })} %` : '…'}
      </p>
      {percent !== null && <Progress value={percent} aria-label={text.offRead} className="h-1.5 bg-primary/15" />}
      {status.kept !== undefined && status.products !== undefined && (
        <p className="text-muted-foreground">{text.kept(status.kept, formatCount(status.kept), formatCount(status.products))}</p>
      )}
      <p className="text-xs text-muted-foreground">{text.duration}</p>
    </div>
  )
}

/**
 * The import's part of a card: progress while it runs, the last failure with Retry, else Rebuild now (Build now
 * without a food database; only with canStart: an admin's, the import is the instance's). Nothing when imports are off
 * in the app (FOOD_IMPORT=off) or the state isn't known.
 */
export function FoodImportPanel({ imports, databaseMissing, canStart = true }: { imports: FoodImport; databaseMissing?: boolean; canStart?: boolean }) {
  const { status, start, startError } = imports
  const [busy, setBusy] = useState(false)
  const text = useT().data.foodImport
  if (!status || status.mode === 'off') return null

  async function startNow() {
    setBusy(true)
    await start('manual')
    setBusy(false)
  }

  return (
    <>
      {status.state === 'running' && <FoodImportProgress status={status} />}
      {status.state === 'failed' && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{text.failed(status.error)}</AlertDescription>
        </Alert>
      )}
      {status.state !== 'running' && canStart && (
        <Button variant="outline" className="h-11 self-start" disabled={busy} onClick={startNow}>
          <RefreshCw /> {status.state === 'failed' ? text.retry : databaseMissing ? text.build : text.rebuild}
        </Button>
      )}
      {startError && <p className="text-sm text-destructive">{startError}</p>}
    </>
  )
}
