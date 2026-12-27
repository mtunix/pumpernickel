import { useRef, useState } from 'react'
import { Check, CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { type AppSettings, applySettings } from '../app/app-settings.ts'
import { formatShortDay, formatTime, localToday } from '../common/dates.ts'
import { type LanguageSetting, localeNames, setLanguage, useLanguageSetting, useT } from '../i18n/index.ts'
import { unitsExample } from '../setup/WelcomePage.tsx'
import { sameActivePerson } from '../common/person.ts'
import { MealNamesCard } from '../diary/MealNamesCard.tsx'
import { RemindersCard } from '../reminders/RemindersCard.tsx'
import { setThemeId, useDarkMode, useThemeId } from '../common/theme.ts'
import { themeById, themes } from '../themes/index.ts'
import { formatNumber, type UnitSystem, useUnits } from '../common/units.ts'
import { useRestTimer } from '../training/rest-state.ts'
import { restTimers } from '../../shared/training/rest.ts'

/**
 * More → Settings, a card each: language & format, units, theme and rest timer, saved with the tap that chooses; the
 * meal names and the reminders, which are typed, with a Save of their own.
 */
export function SettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <LanguageSection />
      <UnitsSection />
      <ThemeSection />
      <RestTimerSection />
      <MealNamesCard />
      <RemindersCard />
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

/** A radio group as one list, a row per choice. */
function Choices(props: { label: string; children: React.ReactNode }) {
  return (
    <div role="radiogroup" aria-label={props.label} className="flex flex-col divide-y overflow-hidden rounded-lg border bg-background">
      {props.children}
    </div>
  )
}

/** A row of a radio group: a label, a line (or a preview) under it and the round tick. */
function Choice(props: { label: string; hint?: string; preview?: React.ReactNode; checked: boolean; onChoose: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={props.checked}
      className={cn(
        'flex min-h-11 items-center gap-3 px-3 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
        props.checked && 'bg-primary/8',
      )}
      onClick={props.onChoose}
    >
      <span className="flex flex-1 flex-col">
        <span className="font-medium">{props.label}</span>
        {props.hint && <span className="text-sm text-muted-foreground">{props.hint}</span>}
        {props.preview}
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

function ErrorLine({ error }: { error: string }) {
  if (!error) return null
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  )
}

/**
 * Saves settings on the server (every phone shows the same) and shows them; a refusal as the error line. One choice after
 * the other, so that the server ends with the one tapped last, and only the last one's answer shows.
 */
function useSaveSettings() {
  const [error, setError] = useState('')
  const last = useRef<Promise<unknown>>(Promise.resolve())
  async function save(change: Partial<AppSettings>) {
    const before = last.current
    const stillTheirs = sameActivePerson()
    const request = before.then(() => (stillTheirs() ? api.put<AppSettings>('/api/settings', change) : undefined))
    const settled = request.catch(() => {})
    last.current = settled
    try {
      const saved = await request
      if (!saved || last.current !== settled) return
      applySettings(Object.fromEntries(Object.keys(change).map((key) => [key, saved[key as keyof AppSettings]]))) // only what was changed here
      setError('')
    } catch (e) {
      if (last.current === settled) setError((e as Error).message)
    }
  }
  return { error, save }
}

const languageOptions: LanguageSetting[] = ['auto', 'en-GB', 'en-US', 'de-DE']

/** How the locale shown writes a number, a date and a time: "1234.5 · Wed 16 Dec · 20:00". */
const formatExample = () => `${formatNumber(1234.5)} · ${formatShortDay(localToday())} · ${formatTime('20:00')}`

/** The language of the texts and the format of numbers, dates and times; automatic follows the browser. */
function LanguageSection() {
  const t = useT()
  const setting = useLanguageSetting()
  const { error, save } = useSaveSettings()

  function choose(value: LanguageSetting) {
    if (value === setting) return
    setLanguage(value) // at once, also when the save fails (then it is kept on this phone only)
    save({ language: value })
  }

  return (
    <Section title={t.settings.language.title} description={t.settings.language.description}>
      <Choices label={t.settings.language.title}>
        {languageOptions.map((value) => (
          <Choice
            key={value}
            label={value === 'auto' ? t.settings.language.auto : localeNames[value]}
            checked={setting === value}
            onChoose={() => choose(value)}
          />
        ))}
      </Choices>
      <p className="text-xs text-muted-foreground">{formatExample()}</p>
      <ErrorLine error={error} />
    </Section>
  )
}

/** Metric or imperial: saved on the server (every phone shows the same), shown at once. */
function UnitsSection() {
  const t = useT()
  const units = useUnits()
  const { error, save } = useSaveSettings()

  return (
    <Section title={t.settings.units.title} description={t.settings.units.description}>
      <Choices label={t.settings.units.title}>
        {(['metric', 'imperial'] as UnitSystem[]).map((value) => (
          <Choice
            key={value}
            label={t.settings.units[value]}
            hint={unitsExample(value)}
            checked={units === value}
            onChoose={() => value !== units && save({ units: value })}
          />
        ))}
      </Choices>
      {units === 'imperial' && <p className="text-xs text-muted-foreground">{t.settings.units.imperialNote}</p>}
      <ErrorLine error={error} />
    </Section>
  )
}

/** The colour theme (client/themes/): saved on the server (every phone shows the same), shown at once. */
function ThemeSection() {
  const t = useT()
  const chosen = themeById(useThemeId()).id // an unknown id shows as the default, as the app does
  const { error, save } = useSaveSettings()

  function choose(id: string) {
    if (id === chosen) return
    setThemeId(id) // at once, also when the save fails (then it is kept on this phone only)
    save({ theme: id })
  }

  return (
    <Section title={t.settings.theme.title} description={t.settings.theme.description}>
      <Choices label={t.settings.theme.title}>
        {themes.map((theme) => (
          <Choice key={theme.id} label={theme.name} preview={<ThemeSwatches id={theme.id} />} checked={chosen === theme.id} onChoose={() => choose(theme.id)} />
        ))}
      </Choices>
      <ErrorLine error={error} />
    </Section>
  )
}

/** The rest timer after a set: off, silent or with sound; saved on the server (every phone does the same). */
function RestTimerSection() {
  const t = useT().settings.restTimer
  const chosen = useRestTimer()
  const { error, save } = useSaveSettings()

  return (
    <Section title={t.title} description={t.description}>
      <Choices label={t.title}>
        {restTimers.map((value) => (
          <Choice key={value} {...t[value]} checked={chosen === value} onChoose={() => value !== chosen && save({ restTimer: value })} />
        ))}
      </Choices>
      {chosen !== 'off' && <p className="text-xs text-muted-foreground">{t.note}</p>}
      <ErrorLine error={error} />
    </Section>
  )
}

/** A theme's colours in the mode the phone is in: background, accent, success and the History ramp. */
function ThemeSwatches({ id }: { id: string }) {
  const theme = themeById(id)
  const colors = useDarkMode() ? theme.dark : theme.light
  const shown = [colors.background, colors.primary, colors.success, colors['zone-low'], colors['zone-in'], colors['zone-high']]
  return (
    <span aria-hidden className="mt-1.5 flex gap-1.5">
      {shown.map((color, i) => (
        <span key={i} className="size-5 rounded-full border" style={{ backgroundColor: color }} />
      ))}
    </span>
  )
}
