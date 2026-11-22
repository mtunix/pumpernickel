import { CloudOff, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

/** In place of a page or card that couldn't be read: offline and never loaded on this phone before. */
export function NotLoaded(props: { what?: string; onRetry?: () => void }) {
  return (
    <Card role="status">
      <CardContent className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
        <p className="flex items-center gap-2 font-medium text-foreground">
          <CloudOff className="size-4" aria-hidden /> {props.what ?? 'This'} hasn't been loaded on this phone yet
        </p>
        <p>It needs a connection the first time; after that it's kept for offline use.</p>
        {props.onRetry && (
          <Button variant="outline" size="sm" onClick={props.onRetry}>
            <RotateCcw /> Try again
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
