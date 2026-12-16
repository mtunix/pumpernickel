import { useEffect, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { api } from './api.ts'
import type { FoodCountryInfo, FoodCountrySetting, FoodStatus } from './diary-types.ts'

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`

// The card's words in one place (for translating them later). Country names come from server/foods/countries.ts.
const text = {
  title: 'Food database',
  description:
    'Generic foods and products for the food search, for one country. After changing it, run the food import again.',
  countryLabel: 'Food country',
  saved: 'Saved.',
  statusFailed: "The food database status can't be loaded right now.",
  missing: (country: string) =>
    `There is no food database yet, so the search finds only your own foods. Run the food import for ${country}.`,
  mismatch: (database: string, country: string) => `The food database is for ${database}. Run the food import again for ${country}.`,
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

/** More → Data: the food country (a setting), which country the food database is for, when it was imported, what it holds. */
export function FoodDatabaseCard() {
  const [status, setStatus] = useState<FoodStatus>()
  const [setting, setSetting] = useState<FoodCountrySetting>()
  const [failed, setFailed] = useState(false)
  const [saveMessage, setSaveMessage] = useState('')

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

  async function choose(code: string) {
    setSaveMessage('')
    try {
      setSetting(await api.put<FoodCountrySetting>('/api/foods/country', { code }))
      setSaveMessage(text.saved)
      await load() // the status says whether foods.db fits the new country
    } catch (error) {
      setSaveMessage((error as Error).message)
    }
  }

  const mismatch = status && mismatchText(status.country, status.databaseCountry)
  const problem = status?.databaseMissing ? text.missing(status.country.name) : mismatch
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
            <NativeSelect id="food-country" value={setting.code} onChange={(e) => choose(e.target.value)}>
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
        {failed && <p className="text-muted-foreground">{text.statusFailed}</p>}
        {problem && (
          <Alert>
            <CircleAlert />
            <AlertDescription>{problem}</AlertDescription>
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
      </CardContent>
    </Card>
  )
}
