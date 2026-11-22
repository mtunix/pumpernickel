import { CircleAlert, CloudOff, CloudUpload, RefreshCw, Sparkles } from 'lucide-react'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { discard, retry } from './offline/queue.ts'
import { useStatus } from './offline/status.ts'
import { applyUpdate } from './offline/updates.ts'

/**
 * Under the header: "Offline — showing saved data", changes waiting to sync, a change the server refused (with its
 * error, Retry and Discard), and "Reload" when a new version of the app is ready.
 */
export function SyncStatus() {
  const status = useStatus()
  const offline = !status.online || status.stale
  const waiting = status.pending - (status.failed ? 1 : 0)
  if (!offline && !waiting && !status.failed && !status.updateReady) return null
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-2 px-4 pt-3">
      {offline && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-amber-500/15 px-3 py-2 text-sm font-medium text-amber-900 dark:text-amber-200">
          <CloudOff className="size-4 shrink-0" aria-hidden />
          Offline — showing saved data
        </p>
      )}
      {waiting > 0 && (
        <p role="status" className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
          <CloudUpload className="size-4 shrink-0" aria-hidden />
          {waiting} {waiting === 1 ? 'change' : 'changes'} waiting to sync{status.syncing && ' (syncing…)'}
        </p>
      )}
      {status.failed && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>Not saved: {status.failed.label}</AlertTitle>
          <AlertDescription>{status.failed.error}</AlertDescription>
          <div className="col-start-2 mt-2 flex gap-2">
            <Button size="sm" variant="outline" onClick={() => retry(status.failed!.seq)}>
              <RefreshCw /> Retry
            </Button>
            <Button size="sm" variant="destructive" onClick={() => discard(status.failed!.seq)}>
              Discard change
            </Button>
          </div>
        </Alert>
      )}
      {status.updateReady && (
        <Alert>
          <Sparkles />
          <AlertDescription>A new version of the app is ready.</AlertDescription>
          {/* centred on the one-line banner (the default top-2 left it sitting on the bottom edge) */}
          <AlertAction className="top-1/2 -translate-y-1/2">
            <Button size="sm" onClick={applyUpdate}>
              Reload
            </Button>
          </AlertAction>
        </Alert>
      )}
    </div>
  )
}
