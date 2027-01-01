import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'

/** What went wrong (the server's words, or no connection); nothing when empty. */
export function ErrorLine({ error, className }: { error: string; className?: string }) {
  if (!error) return null
  return (
    <Alert variant="destructive" className={className}>
      <CircleAlert />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  )
}
