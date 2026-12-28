// Without a server, in Safari on an iPhone or iPad: the app belongs on the home screen before anything is entered.
// Safari deletes what a site keeps after seven days without a visit, an app on the home screen keeps it; and that app
// starts empty, as the two share nothing. So it is said in the setup's first step, and nowhere once there is data.
import { Share } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { inMobileSafari } from '../common/user-agent.ts'
import { useT } from '../i18n/index.ts'

export function HomeScreenFirst() {
  const t = useT().standalone.homeScreen
  if (!inMobileSafari(navigator as Navigator & { standalone?: boolean })) return null
  return (
    <Card role="region" aria-label={t.title} className="border-primary/40 bg-primary/8">
      <CardHeader>
        <h2 className="flex items-center gap-2 font-heading text-base font-semibold">
          <Share className="size-5 shrink-0 text-primary" aria-hidden /> {t.title}
        </h2>
        <CardDescription className="text-foreground">{t.why}</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
          {t.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}
