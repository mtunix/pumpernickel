import { CircleAlert, CloudOff, CloudUpload, Hourglass, RefreshCw, Sparkles } from 'lucide-react'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useT } from '../i18n/index.ts'
import { discard, pendingWrites, retry } from '../offline/queue.ts'
import { type LostWrite, setStatus, useStatus } from '../offline/status.ts'
import { applyUpdate } from '../offline/updates.ts'
import { labelOf } from '../offline/writes.ts'

/**
 * Under the header: "Offline — showing saved data" (or "Server busy" when the server asked to wait), changes waiting to sync, a change the server refused (with its
 * error, Retry and Discard), and "Reload" when a new version of the app is ready.
 */
export function SyncStatus() {
  const all = useT()
  const t = all.offline.status
  const status = useStatus()
  const offline = !status.online || status.stale
  // Saved data while the server is reachable: it asked to wait (rate limit), see common/api.ts
  const busy = status.online && status.stale
  const waiting = status.pending - (status.failed ? 1 : 0)
  if (!offline && !waiting && !status.failed && !status.lost.length && !status.updateReady) return null
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-2 px-4 pt-3">
      {offline && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-amber-600/50 bg-amber-500/15 px-3 py-2 text-sm font-medium text-amber-900 dark:border-amber-400/50 dark:text-amber-200"
        >
          {busy ? <Hourglass className="size-4 shrink-0" aria-hidden /> : <CloudOff className="size-4 shrink-0" aria-hidden />}
          {busy ? t.busy : t.offline}
        </p>
      )}
      {waiting > 0 && (
        <p role="status" className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
          <CloudUpload className="size-4 shrink-0" aria-hidden />
          {t.waiting(waiting)}
          {status.syncing && t.syncing}
        </p>
      )}
      {status.failed && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>{t.notSaved(failedLabel(status.failed))}</AlertTitle>
          <AlertDescription>{status.failed.error}</AlertDescription>
          <div className="col-start-2 mt-2 flex gap-2">
            <Button size="sm" variant="outline" onClick={() => retry(status.failed!.seq)}>
              <RefreshCw /> {t.retry}
            </Button>
            <Button size="sm" variant="destructive" onClick={() => discard(status.failed!.seq)}>
              {t.discard}
            </Button>
          </div>
        </Alert>
      )}
      {status.lost.map((lost, i) => (
        <Alert key={i} variant="destructive">
          <CircleAlert />
          <AlertTitle>{lostLabel(lost) ? t.notSaved(lostLabel(lost)) : all.standalone.leftBehind.title}</AlertTitle>
          <AlertDescription>{all.standalone.leftBehind.text(lost.why)}</AlertDescription>
          <div className="col-start-2 mt-2 flex">
            <Button size="sm" variant="outline" onClick={() => setStatus({ lost: status.lost.filter((other) => other !== lost) })}>
              {all.standalone.leftBehind.ok}
            </Button>
          </div>
        </Alert>
      ))}
      {status.updateReady && (
        <Alert>
          <Sparkles />
          <AlertDescription>{t.updateReady}</AlertDescription>
          {/* centred on the one-line banner (the default top-2 left it sitting on the bottom edge) */}
          <AlertAction className="top-1/2 -translate-y-1/2">
            <Button size="sm" onClick={applyUpdate}>
              {t.reload}
            </Button>
          </AlertAction>
        </Alert>
      )}
    </div>
  )
}

/** The name of a change nobody waited for, with that of the food or exercise when it says one. */
function lostLabel({ method, url, body }: LostWrite) {
  const { name, quick } = JSON.parse(body || '{}') as { name?: unknown; quick?: { name?: unknown } }
  return labelOf(method, url, { name: quick?.name ?? name })
}

/** The refused change's name in the language shown (made again from the queued write, so a change of language shows). */
function failedLabel(failed: { seq: number; label: string }) {
  const item = pendingWrites().find((write) => write.seq === failed.seq)
  return (item && labelOf(item.method, item.url, item.optimistic)) || failed.label
}
