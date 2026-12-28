// The setup's first step (WelcomePage.tsx): the language & format, or an import from ONT; without a server a backup instead.
import { useState } from 'react'
import { ChevronRight, History, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '../../common/api.ts'
import { standalone } from '../../common/standalone.ts'
import { OntImportCard } from '../../data/OntImportCard.tsx'
import { RestoreCard } from '../../data/RestoreCard.tsx'
import type { AppSettings } from '../../app/app-settings.ts'
import { type Locale, localeNames, setLanguage, useLocale, useT } from '../../i18n/index.ts'
import { locales } from '../../../shared/locale.ts'
import { ChoiceRow, StepCard } from './step-parts.tsx'
import { fileUrl } from '../../common/base.ts'
import { DataGone } from '../DataGone.tsx'
import { HomeScreenFirst } from '../HomeScreenFirst.tsx'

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

/** empty: the setup was never done with the data there is now. */
export function WelcomeStep({ empty, onNext }: { empty: boolean; onNext: () => void }) {
  const all = useT()
  const t = all.setup.welcome
  const [ont, setOnt] = useState(false)
  const [backup, setBackup] = useState(false)
  return (
    <>
      <img src={fileUrl('icons/icon.svg')} alt="" className="mx-auto mt-2 size-24" />
      {standalone && empty && <DataGone />}
      {standalone && <HomeScreenFirst />}
      <StepCard
        first
        title={t.title}
        description={t.description}
        action={
          <Button className="h-11" onClick={onNext}>
            {t.getStarted} <ChevronRight />
          </Button>
        }
      >
        <LanguageChoice />
        {standalone && (
          <Button variant="outline" className="h-11" aria-expanded={backup} onClick={() => setBackup(true)}>
            <History /> {all.standalone.backup.restore.haveOne}
          </Button>
        )}
        {!standalone && (
          <Button variant="outline" className="h-11" aria-expanded={ont} onClick={() => setOnt(true)}>
            <Upload /> {t.ont}
          </Button>
        )}
        {/* (Right below its button, which stays: "Get started" goes down, not under the finger.) */}
        {backup && <RestoreCard />}
      </StepCard>
      {ont && <OntImportCard />}
    </>
  )
}
