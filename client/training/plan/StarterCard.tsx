import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { navigate } from '../../app/router.ts'
import { useT } from '../../i18n/index.ts'
import { StarterPlans } from '../../setup/StarterPlans.tsx'

/**
 * On an empty plan of today: start from a starter plan (its exercises and days go into this plan), or build your own,
 * with exercises first when there are none.
 */
export function StarterCard(props: { needsExercises: boolean; onAdded: () => void }) {
  const t = useT().plan.starter
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <StarterPlans onAdded={props.onAdded} />
      </CardContent>
      {props.needsExercises && (
        <CardFooter className="flex-col items-stretch gap-1 border-t bg-muted/50 py-3">
          <p className="text-sm text-muted-foreground">{t.buildOwn}</p>
          <Button variant="outline" className="h-11 justify-between" onClick={() => navigate({ tab: 'more', page: 'exercises' })}>
            {t.addExercisesFirst} <ChevronRight />
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}
