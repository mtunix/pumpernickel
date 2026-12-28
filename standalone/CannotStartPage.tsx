import { Button } from '@/components/ui/button'
import { SignInFrame } from '../client/accounts/signin/Frame.tsx'
import { useT } from '../client/i18n/index.ts'
import type { StartProblem } from './open.ts'

/** In place of the app when its database can't be opened: why, and to try again (open.ts has tried for a while). */
export function CannotStartPage({ problem, onAgain = () => location.reload() }: { problem: StartProblem; onAgain?: () => void }) {
  const t = useT().standalone.cannotStart
  return (
    <SignInFrame title={t.title} description={t[problem]}>
      <Button className="h-11" onClick={onAgain}>
        {t.again}
      </Button>
    </SignInFrame>
  )
}
