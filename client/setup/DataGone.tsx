// Without a server, in the setup's first step, of an empty app: if there was data here before, that is gone
// (common/data-before.ts). It says so, and that a backup brings it back; the button for that is just below.
import { Card, CardDescription, CardHeader } from '@/components/ui/card'
import { hadDataBefore } from '../common/data-before.ts'
import { useT } from '../i18n/index.ts'

export function DataGone() {
  const t = useT().standalone.dataGone
  if (!hadDataBefore()) return null
  return (
    <Card role="region" aria-label={t.title} className="border-primary/40 bg-primary/8">
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription className="text-foreground">{t.text}</CardDescription>
      </CardHeader>
    </Card>
  )
}
