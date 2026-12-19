// The setup's first step (WelcomePage.tsx): the language & format, or an import from ONT. With what every step
// shows: its card (StepCard) and the big tick boxes (ChoiceRow).
import { useState } from 'react'
import { Check, ChevronRight, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { api } from '../../common/api.ts'
import { OntImportCard } from '../../data/OntImportCard.tsx'
import type { AppSettings } from '../../app/app-settings.ts'
import { type Locale, localeNames, setLanguage, useLocale, useT } from '../../i18n/index.ts'
import { locales } from '../../../shared/locale.ts'

/** A step's card: title, a line on it, its content and, at the bottom, its main button and "Skip". */
export function StepCard(props: { title: string; description?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; onSkip?: () => void }) {
  const t = useT().setup
  return (
    <Card role="region" aria-label={props.title}>
      <CardHeader>
        <h2 className="font-heading text-lg font-semibold">{props.title}</h2>
        {props.description && <CardDescription>{props.description}</CardDescription>}
      </CardHeader>
      {props.children && <CardContent className="flex flex-col gap-4">{props.children}</CardContent>}
      {(props.action || props.onSkip) && (
        <CardFooter className="flex-col items-stretch gap-2 border-t bg-muted/50 py-3">
          {props.action}
          {props.onSkip && (
            <Button variant="ghost" className="h-11 text-muted-foreground" onClick={props.onSkip}>
              {t.skipStep}
            </Button>
          )}
        </CardFooter>
      )}
    </Card>
  )
}

/**
 * The very first question: the language & format, preselected from the browser ('auto' resolved). A choice shows at
 * once and is saved as that language (else it stays 'auto'); the starter content is added in it later on.
 */
function LanguageChoice() {
  const t = useT()
  const locale = useLocale()

  function choose(value: Locale) {
    setLanguage(value)
    api.put<AppSettings>('/api/settings', { language: value }).catch(() => {}) // else it can be set under More → Settings
  }

  return (
    <div role="radiogroup" aria-label={t.setup.language.label} className="flex flex-col gap-2">
      <span className="text-sm font-medium">{t.setup.language.label}</span>
      {locales.map((value) => (
        <ChoiceRow key={value} role="radio" label={localeNames[value]} checked={locale === value} onChange={() => choose(value)} />
      ))}
      <span className="text-sm text-muted-foreground">{t.setup.language.hint}</span>
    </div>
  )
}

export function WelcomeStep({ onNext }: { onNext: () => void }) {
  const t = useT().setup.welcome
  const [ont, setOnt] = useState(false)
  return (
    <>
      <img src="/icons/icon.svg" alt="" className="mx-auto mt-2 size-24" />
      <StepCard
        title={t.title}
        description={t.description}
        action={
          <Button className="h-11" onClick={onNext}>
            {t.getStarted} <ChevronRight />
          </Button>
        }
      >
        <LanguageChoice />
        {!ont && (
          <Button variant="outline" className="h-11" onClick={() => setOnt(true)}>
            <Upload /> {t.ont}
          </Button>
        )}
      </StepCard>
      {ont && <OntImportCard />}
    </>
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
