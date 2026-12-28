// Without a server: where the data is and what would lose it (in Safari on an iPhone soon, so there the way to the home
// screen, which takes a backup along: the two share nothing), that the browser may be asked to keep it (navigator.storage.persist;
// standalone/keep-data.ts asks by itself where that shows the person nothing; nothing depends on the answer), and installing the app.
import { useEffect, useState } from 'react'
import { Check, MonitorDown, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { useInstall } from '../common/install.ts'
import { inMobileSafari } from '../common/user-agent.ts'
import { useT } from '../i18n/index.ts'

/** What the browser said of keeping the data: not asked yet, it does, or it would rather not. */
type Kept = 'unasked' | 'kept' | 'refused'

export function DeviceCard() {
  const { device: t, homeScreen } = useT().standalone
  const safari = inMobileSafari(navigator as Navigator & { standalone?: boolean })
  const install = useInstall()
  const [kept, setKept] = useState<Kept>()

  useEffect(() => {
    let shown = true
    navigator.storage?.persisted?.().then(
      (already) => shown && setKept(already ? 'kept' : 'unasked'),
      () => {}, // (a browser that can't say: nothing is offered)
    )
    return () => void (shown = false)
  }, [])

  async function ask() {
    setKept((await navigator.storage.persist().catch(() => false)) ? 'kept' : 'refused')
  }

  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3 text-sm">
        {safari && (
          <>
            <p>{t.safari.why}</p>
            <ol className="flex list-decimal flex-col gap-1 pl-5">
              {[t.safari.backup, ...homeScreen.steps.slice(0, 2), t.safari.restore].map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </>
        )}
        {kept === 'unasked' && !safari && (
          <>
            <p>{t.mayBeCleared}</p>
            <Button variant="outline" onClick={ask}>
              <ShieldCheck /> {t.keep}
            </Button>
          </>
        )}
        <div role="status" className="empty:hidden">
          {kept === 'kept' && (
            <p className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> {t.kept}
            </p>
          )}
          {kept === 'refused' && <p>{t.refused}</p>}
        </div>
        {install && (
          <Button variant="outline" onClick={install}>
            <MonitorDown /> {t.install}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
