// Without a server: the changes a closed page left that can't be made any more (standalone/unanswered.ts), named until
// they are put away. That is found out at any time, also in the middle of a tap, so the notice comes over the page, above
// the bottom bar, and moves nothing; for its first second a tap goes through to what is below it. All are in one, with
// one OK that stays where it is: after a tap on it no other comes under the finger.
import { useEffect, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useT } from '../i18n/index.ts'
import { type LostWrite, setStatus, useStatus } from '../offline/status.ts'
import { labelOf } from '../offline/writes.ts'

export function LostChanges() {
  const { offline, standalone } = useT()
  const t = standalone.leftBehind
  const { lost } = useStatus()
  const [seen, setSeen] = useState<typeof lost>()
  useEffect(() => {
    const timer = setTimeout(() => setSeen(lost), 1000)
    return () => clearTimeout(timer)
  }, [lost])
  if (!lost.length) return null
  return (
    <div
      className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 mx-auto max-w-xl px-4"
      style={{ pointerEvents: seen === lost ? undefined : 'none' }}
    >
      <Alert variant="destructive" className="max-h-[60svh] animate-in overflow-y-auto shadow-lg duration-300 fade-in">
        <CircleAlert />
        {lost.map((change, i) => (
          <div key={i} className="col-start-2 not-first-of-type:mt-2">
            <AlertTitle>{labelOfLost(change) ? offline.status.notSaved(labelOfLost(change)) : t.title}</AlertTitle>
            <AlertDescription>{t.text(change.why)}</AlertDescription>
          </div>
        ))}
        <div className="col-start-2 mt-2 flex">
          <Button className="h-11" variant="outline" onClick={() => setStatus({ lost: [] })}>
            {t.ok}
          </Button>
        </div>
      </Alert>
    </div>
  )
}

/** The name of a change nobody waited for, with that of the food or exercise when it says one. */
function labelOfLost({ method, url, body }: LostWrite) {
  const { name, quick } = JSON.parse(body || '{}') as { name?: unknown; quick?: { name?: unknown } }
  return labelOf(method, url, { name: quick?.name ?? name })
}
