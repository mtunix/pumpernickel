import { useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useMe } from '../accounts/account.ts'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import type { FoodCountryInfo, FoodCountrySetting, FoodStatus } from '../diary/diary-types.ts'
import { formatMomentDate } from '../common/dates.ts'
import { countryName, FoodImportPanel, useFoodImport } from './FoodImport.tsx'
import { getLocale, getT, useT } from '../i18n/index.ts'
import { formatCount, formatNumber } from '../common/units.ts'

/** A count with its noun, from the texts: count(3, t.products) → "3 products". */
const count = (n: number, noun: (n: number, count: string) => string) => noun(n, formatCount(n))

/** When foods.db was built for another country than the food country, it isn't used: what to do. */
export function mismatchText(country?: FoodCountryInfo, database?: FoodCountryInfo | null) {
  if (!country || !database || database.code === country.code) return null
  return getT().data.foodDatabase.mismatch(countryName(database), countryName(country))
}

/**
 * More → Data: the food country (a setting), which country the food database is for, when it was imported, what it
 * holds, and its import (FoodImport.tsx): progress, the last failure, Rebuild now. A new country is confirmed first,
 * since it starts the import (unless imports are off in the app). Both are the instance's: a member sees them, an
 * admin changes them.
 */
export function FoodDatabaseCard() {
  const statusRead = usePageData<FoodStatus>('/api/foods/status')
  const settingRead = usePageData<FoodCountrySetting>('/api/foods/country')
  const [saved, setSaved] = useState<{ base: FoodCountrySetting; setting: FoodCountrySetting }>() // until read again
  const both = statusRead.data !== undefined && settingRead.data !== undefined // shown together
  const status = both ? statusRead.data : undefined
  const setting = !both ? undefined : saved && saved.base === settingRead.data ? saved.setting : settingRead.data
  const failed = statusRead.failed || settingRead.failed
  const [saveMessage, setSaveMessage] = useState('')
  const [switchTo, setSwitchTo] = useState<{ code: string; name: string }>() // a picked country, waiting for Switch
  const imports = useFoodImport(() => load()) // a finished import changes the status
  const t = useT()
  const text = t.data.foodDatabase
  const importsOn = imports.status !== undefined && imports.status.mode !== 'off'
  // The food country and its import are the instance's: an admin's to change (with AUTH=none, the one person is one).
  const me = useMe()
  const admin = !me || me.role === 'admin'

  // the status and the setting, both
  function load() {
    statusRead.reload()
    settingRead.reload()
  }

  function pick(code: string) {
    setSaveMessage('')
    if (!importsOn) return choose(code)
    const country = setting?.countries.find((c) => c.code === code)
    setSwitchTo(country && { code, name: countryName(country) })
  }

  async function choose(code: string) {
    setSwitchTo(undefined)
    setSaveMessage('')
    try {
      const answer = await api.put<FoodCountrySetting>('/api/foods/country', { code })
      if (settingRead.data) setSaved({ base: settingRead.data, setting: answer })
      setSaveMessage(t.common.saved)
      if (importsOn) await imports.start('country')
      load() // the status says whether foods.db fits the new country
    } catch (error) {
      setSaveMessage((error as Error).message)
    }
  }

  const mismatch = status && mismatchText(status.country, status.databaseCountry)
  const problem = status?.databaseMissing ? text.missing : mismatch
  const importedAt = status?.importedAt ? formatMomentDate(status.importedAt) : null
  const options = (setting?.countries ?? [])
    .map((country) => ({ code: country.code, name: countryName(country, true) }))
    .sort((a, b) => a.name.localeCompare(b.name, getLocale()))

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{text.title}</h2>
        <CardDescription>{text.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {setting && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="food-country" className="font-medium">
              {text.countryLabel}
            </label>
            <NativeSelect id="food-country" value={setting.code} disabled={!admin} onChange={(e) => pick(e.target.value)}>
              {options.map((country) => (
                <NativeSelectOption key={country.code} value={country.code}>
                  {country.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {saveMessage && (
              <span role="status" className="text-muted-foreground">
                {saveMessage}
              </span>
            )}
          </div>
        )}
        {switchTo && (
          <div role="group" aria-label={text.switchGroup} className="flex flex-col gap-2 rounded-lg border p-2.5">
            <p>{text.confirm(switchTo.name, formatNumber(1.5))}</p>
            <div className="flex gap-2">
              <Button className="h-11" onClick={() => choose(switchTo.code)}>
                {text.switch}
              </Button>
              <Button variant="ghost" className="h-11" onClick={() => setSwitchTo(undefined)}>
                {t.common.cancel}
              </Button>
            </div>
          </div>
        )}
        {failed && <p className="text-muted-foreground">{text.statusFailed}</p>}
        {problem && (
          <Alert>
            <CircleAlert />
            <AlertDescription>
              {problem}
              {imports.status?.mode === 'off' && status && ` ${text.importOff(countryName(status.country))}`}
            </AlertDescription>
          </Alert>
        )}
        {status && !problem && (
          <>
            <p>{text.builtFor(countryName(status.country), importedAt)}</p>
            <ul className="text-muted-foreground">
              {!!status.bls?.rows && <li>{text.source('BLS 4.0', count(status.bls.rows, text.genericFoods))}</li>}
              {!!status.usda?.rows && <li>{text.source('USDA FoodData Central', count(status.usda.rows, text.genericFoods))}</li>}
              {status.off && <li>{text.source('Open Food Facts', count(status.off.rows, text.products))}</li>}
            </ul>
          </>
        )}
        <FoodImportPanel imports={imports} databaseMissing={status?.databaseMissing} canStart={admin} />
        {!admin && <p className="text-muted-foreground">{text.adminOnly}</p>}
      </CardContent>
    </Card>
  )
}
