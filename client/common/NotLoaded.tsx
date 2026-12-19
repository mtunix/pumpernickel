import { CloudOff, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useT } from '../i18n/index.ts'

/** In place of a page or card that couldn't be read: offline and never loaded on this phone before. */
export function NotLoaded(props: { what?: string; onRetry?: () => void }) {
  const t = useT()
  return (
    <Card role="status">
      <CardContent className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
        <p className="flex items-center gap-2 font-medium text-foreground">
          <CloudOff className="size-4" aria-hidden /> {t.common.notLoaded.title(props.what)}
        </p>
        <p>{t.common.notLoaded.text}</p>
        {props.onRetry && (
          <Button variant="outline" size="sm" onClick={props.onRetry}>
            <RotateCcw /> {t.common.retry}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
