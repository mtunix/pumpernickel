import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import type { FoodCountrySetting } from '../diary/diary-types.ts'
import { getLocale, useT } from '../i18n/index.ts'
import { countryName } from './food-data-text.ts'

/** The picker of the food country, with its label; children: what stands beside it (that it was saved, an error). */
export function FoodCountrySelect(props: { setting: FoodCountrySetting; disabled?: boolean; onPick: (code: string) => void; children?: React.ReactNode }) {
  const options = props.setting.countries
    .map((country) => ({ code: country.code, name: countryName(country, true) }))
    .sort((a, b) => a.name.localeCompare(b.name, getLocale()))
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="food-country" className="font-medium">
        {useT().data.foodDatabase.countryLabel}
      </label>
      <NativeSelect id="food-country" value={props.setting.code} disabled={props.disabled} onChange={(e) => props.onPick(e.target.value)}>
        {options.map((country) => (
          <NativeSelectOption key={country.code} value={country.code}>
            {country.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {props.children}
    </div>
  )
}
