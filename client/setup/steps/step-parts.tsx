// What the setup's steps are made of: a step's card and the big tick boxes.
import { useEffect, useRef } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { useT } from '../../i18n/index.ts'

/**
 * A step's card: title, a line on it, its content and, at the bottom, its main button, "Back" and "Skip". The title takes the
 * focus, which the button of the card before had; not the setup's first card's.
 */
export function StepCard(props: {
  first?: boolean
  title: string
  description?: React.ReactNode
  children?: React.ReactNode
  action?: React.ReactNode
  onBack?: () => void
  onSkip?: () => void
}) {
  const all = useT()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!props.first) heading.current?.focus({ preventScroll: true })
  }, [props.first, props.title])
  return (
    <Card role="region" aria-label={props.title}>
      <CardHeader>
        <h2 ref={heading} tabIndex={-1} className="font-heading text-lg font-semibold outline-none">
          {props.title}
        </h2>
        {props.description && <CardDescription>{props.description}</CardDescription>}
      </CardHeader>
      {props.children && <CardContent className="flex flex-col gap-4">{props.children}</CardContent>}
      {(props.action || props.onBack || props.onSkip) && (
        <CardFooter className="flex-col items-stretch gap-2 border-t bg-muted/50 py-3">
          {props.action}
          {(props.onBack || props.onSkip) && (
            <div className="flex justify-center gap-2">
              {props.onBack && (
                <Button variant="ghost" className="h-11 flex-1 text-muted-foreground" onClick={props.onBack}>
                  <ChevronLeft /> {all.common.back}
                </Button>
              )}
              {props.onSkip && (
                <Button variant="ghost" className="h-11 flex-1 text-muted-foreground" onClick={props.onSkip}>
                  {all.setup.skipStep}
                </Button>
              )}
            </div>
          )}
        </CardFooter>
      )}
    </Card>
  )
}

/** A big tick box: a whole row to tap. */
export function ChoiceRow(props: {
  checked: boolean
  onChange: () => void
  icon?: React.ReactNode
  label: string
  hint?: string
  role?: 'checkbox' | 'radio'
}) {
  return (
    <button
      type="button"
      role={props.role ?? 'checkbox'}
      aria-checked={props.checked}
      className={cn(
        'flex min-h-12 w-full items-center gap-3 rounded-lg border bg-background px-3 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        props.checked && 'border-primary ring-1 ring-primary',
      )}
      onClick={props.onChange}
    >
      {props.icon}
      <span className="flex flex-1 flex-col">
        <span className="font-medium">{props.label}</span>
        {props.hint && <span className="text-sm text-muted-foreground">{props.hint}</span>}
      </span>
      <span
        aria-hidden
        className={cn(
          'flex size-5 shrink-0 items-center justify-center rounded-full border',
          props.checked && 'border-primary bg-primary text-primary-foreground',
        )}
      >
        {props.checked && <Check className="size-3.5" />}
      </span>
    </button>
  )
}
