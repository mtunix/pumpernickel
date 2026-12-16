import { useEffect, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { api } from './api.ts'
import type { FoodCountryInfo, FoodCountrySetting, FoodStatus } from './diary-types.ts'
import { FoodImportPanel, useFoodImport } from './FoodImport.tsx'

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`

// The card's words in one place (for translating them later). Country names come from server/foods/countries.ts.
const text = {
  title: 'Food database',
  description: 'Generic foods and products for the food search, for one country. Rebuilt monthly from the sources.',
  countryLabel: 'Food country',
  saved: 'Saved.',
  statusFailed: "The food database status can't be loaded right now.",
  missing: 'There is no food database yet, so the search finds only your own foods.',
  mismatch: (database: string, country: string) => `The food database is for ${database}; it needs rebuilding for ${country}.`,
  // FOOD_IMPORT=off: whoever runs the server runs the import (README "Food data")
  importOff: (country: string) => `The food import is run on the server, not from the app: run it for ${country}.`,
  confirm: (country: string) =>
    `Switch to ${country}? The food database is rebuilt: about 10 minutes, downloads about 1.5 GB; your own foods stay.`,
  switch: 'Switch',
  cancel: 'Cancel',
  builtFor: (country: string, importedAt: string | null) => `For ${country}${importedAt ? `, imported ${importedAt}` : ''}.`,
  bls: (rows: number) => `BLS 4.0: ${count(rows, 'generic food', 'generic foods')}`,
  usda: (rows: number) => `USDA FoodData Central: ${count(rows, 'generic food', 'generic foods')}`,
  off: (rows: number) => `Open Food Facts: ${count(rows, 'product', 'products')}`,
}

/** When foods.db was built for another country than the food country, it isn't used: what to do. */
export function mismatchText(country?: FoodCountryInfo, database?: FoodCountryInfo | null) {
  if (!country || !database || database.code === country.code) return null
  return text.mismatch(database.name, country.name)
}

/** "the United Kingdom" → "United Kingdom", for the list. */
const listName = (name: string) => name.replace(/^the /, '')

/**
 * More → Data: the food country (a setting), which country the food database is for, when it was imported, what it
 * holds, and its import (FoodImport.tsx): progress, the last failure, Rebuild now. A new country is confirmed first,
 * since it starts the import (unless imports are off in the app).
 */
export function FoodDatabaseCard() {
  const [status, setStatus] = useState<FoodStatus>()
  const [setting, setSetting] = useState<FoodCountrySetting>()
  const [failed, setFailed] = useState(false)
  const [saveMessage, setSaveMessage] = useState('')
  const [switchTo, setSwitchTo] = useState<{ code: string; name: string }>() // a picked country, waiting for Switch
  const imports = useFoodImport(() => load()) // a finished import changes the status
  const importsOn = imports.status !== undefined && imports.status.mode !== 'off'

  // the status and the setting, both; current: false once the card is gone (an answer then is dropped)
  async function load(current = () => true) {
    try {
      const [loadedStatus, loadedSetting] = await Promise.all([
        api.get<FoodStatus>('/api/foods/status'),
        api.get<FoodCountrySetting>('/api/foods/country'),
      ])
      if (!current()) return
      setStatus(loadedStatus)
      setSetting(loadedSetting)
      setFailed(false)
    } catch {
      if (current()) setFailed(true)
    }
  }

  useEffect(() => {
    let current = true
    load(() => current)
    return () => {
      current = false
    }
  }, [])

  function pick(code: string) {
    setSaveMessage('')
    if (!importsOn) return choose(code)
    const country = setting?.countries.find((c) => c.code === code)
    setSwitchTo(country && { code, name: country.name })
  }

  async function choose(code: string) {
    setSwitchTo(undefined)
    setSaveMessage('')
    try {
      setSetting(await api.put<FoodCountrySetting>('/api/foods/country', { code }))
      setSaveMessage(text.saved)
      if (importsOn) await imports.start('country')
      await load() // the status says whether foods.db fits the new country
    } catch (error) {
      setSaveMessage((error as Error).message)
    }
  }

  const mismatch = status && mismatchText(status.country, status.databaseCountry)
  const problem = status?.databaseMissing ? text.missing : mismatch
  const importedAt = status?.importedAt
    ? new Date(status.importedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : null
  const options = [...(setting?.countries ?? [])].sort((a, b) => listName(a.name).localeCompare(listName(b.name), 'en'))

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
            <NativeSelect id="food-country" value={setting.code} onChange={(e) => pick(e.target.value)}>
              {options.map((country) => (
                <NativeSelectOption key={country.code} value={country.code}>
                  {listName(country.name).charAt(0).toUpperCase() + listName(country.name).slice(1)}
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
          <div role="group" aria-label="Switch the food country" className="flex flex-col gap-2 rounded-lg border p-2.5">
            <p>{text.confirm(switchTo.name)}</p>
            <div className="flex gap-2">
              <Button className="h-11" onClick={() => choose(switchTo.code)}>
                {text.switch}
              </Button>
              <Button variant="ghost" className="h-11" onClick={() => setSwitchTo(undefined)}>
                {text.cancel}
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
              {imports.status?.mode === 'off' && status && ` ${text.importOff(status.country.name)}`}
            </AlertDescription>
          </Alert>
        )}
        {status && !problem && (
          <>
            <p>{text.builtFor(status.country.name, importedAt)}</p>
            <ul className="text-muted-foreground">
              {!!status.bls?.rows && <li>{text.bls(status.bls.rows)}</li>}
              {!!status.usda?.rows && <li>{text.usda(status.usda.rows)}</li>}
              {status.off && <li>{text.off(status.off.rows)}</li>}
            </ul>
          </>
        )}
        <FoodImportPanel imports={imports} databaseMissing={status?.databaseMissing} />
      </CardContent>
    </Card>
  )
}
