import { useState } from 'react'
import { Check, CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { api } from './api.ts'
import { unitsExample } from './setup/WelcomePage.tsx'
import { type AppSettings, setUnits, type UnitSystem, useUnits } from './units.ts'

/** More → Settings: app-wide settings, one section each (for now the units). */
export function SettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <UnitsSection />
    </div>
  )
}

/** A section of the settings page: a card with a title and a line on it. */
function Section(props: { title: string; description: string; children: React.ReactNode }) {
  return (
    <Card role="region" aria-label={props.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{props.title}</h2>
        <CardDescription>{props.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{props.children}</CardContent>
    </Card>
  )
}

const unitChoices: { value: UnitSystem; label: string }[] = [
  { value: 'metric', label: 'Metric' },
  { value: 'imperial', label: 'Imperial' },
]

/** Metric or imperial: saved on the server (every phone shows the same), shown at once. */
function UnitsSection() {
  const units = useUnits()
  const [error, setError] = useState('')

  async function choose(value: UnitSystem) {
    if (value === units) return
    try {
      const saved = await api.put<AppSettings>('/api/settings', { units: value })
      setUnits(saved.units)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Section
      title="Units"
      description="How weights, heights and amounts are shown and entered. What is stored stays the same, so you can switch any time; kcal stay kcal."
    >
      <div role="radiogroup" aria-label="Units" className="grid grid-cols-2 gap-2">
        {unitChoices.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={units === value}
            className={cn(
              'flex min-h-12 items-center gap-3 rounded-lg border bg-background px-3 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              units === value && 'border-primary ring-1 ring-primary',
            )}
            onClick={() => choose(value)}
          >
            <span className="flex flex-1 flex-col">
              <span className="font-medium">{label}</span>
              <span className="text-sm text-muted-foreground">{unitsExample(value)}</span>
            </span>
            <span
              aria-hidden
              className={cn('flex size-5 shrink-0 items-center justify-center rounded-full border', units === value && 'border-primary bg-primary text-primary-foreground')}
            >
              {units === value && <Check className="size-3.5" />}
            </span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Imperial: body weight and lifted weights in lb, height in feet and inches, waist and neck in inches, macros in g
        per lb, and food amounts in oz (fl oz for drinks; g and ml can still be typed). Nutrients stay per 100 g.
      </p>
      {error && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </Section>
  )
}
