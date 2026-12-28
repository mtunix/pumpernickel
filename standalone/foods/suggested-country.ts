// The food country the app without a server starts with, until the person picks one. It is guessed from
// what the browser says: looking up the country of the device's address would tell another service of the person.
import { foodCountries } from '../../server/food-data/countries.ts'
import { localeFromLanguages } from '../../shared/locale.ts'

// The time zones of each food country: the tz database's names (zone.tab) and the ones browsers have for them (CLDR's, as
// "Asia/Calcutta"), with those that were merged into others since. Not every browser can list a country's itself.
const timeZones: Record<string, string> = {
  AT: 'Europe/Vienna',
  AU: `
    Antarctica/Macquarie Australia/Adelaide Australia/Brisbane Australia/Broken_Hill Australia/Currie Australia/Darwin
    Australia/Eucla Australia/Hobart Australia/Lindeman Australia/Lord_Howe Australia/Melbourne Australia/Perth
    Australia/Sydney`,
  BE: 'Europe/Brussels',
  BG: 'Europe/Sofia',
  BR: `
    America/Araguaina America/Bahia America/Belem America/Boa_Vista America/Campo_Grande America/Cuiaba America/Eirunepe
    America/Fortaleza America/Maceio America/Manaus America/Noronha America/Porto_Velho America/Recife America/Rio_Branco
    America/Santarem America/Sao_Paulo`,
  CA: `
    America/Atikokan America/Blanc-Sablon America/Cambridge_Bay America/Coral_Harbour America/Creston America/Dawson
    America/Dawson_Creek America/Edmonton America/Fort_Nelson America/Glace_Bay America/Goose_Bay America/Halifax
    America/Inuvik America/Iqaluit America/Moncton America/Montreal America/Nipigon America/Pangnirtung
    America/Rainy_River America/Rankin_Inlet America/Regina America/Resolute America/St_Johns America/Swift_Current
    America/Thunder_Bay America/Toronto America/Vancouver America/Whitehorse America/Winnipeg America/Yellowknife`,
  CH: 'Europe/Zurich',
  CY: 'Asia/Famagusta Asia/Nicosia',
  CZ: 'Europe/Prague',
  DE: 'Europe/Berlin Europe/Busingen',
  DK: 'Europe/Copenhagen',
  EE: 'Europe/Tallinn',
  ES: 'Africa/Ceuta Atlantic/Canary Europe/Madrid',
  FI: 'Europe/Helsinki',
  FR: 'Europe/Paris',
  GB: 'Europe/London',
  GR: 'Europe/Athens',
  HR: 'Europe/Zagreb',
  HU: 'Europe/Budapest',
  IE: 'Europe/Dublin',
  IN: 'Asia/Calcutta Asia/Kolkata',
  IT: 'Europe/Rome',
  JP: 'Asia/Tokyo',
  LT: 'Europe/Vilnius',
  LU: 'Europe/Luxembourg',
  LV: 'Europe/Riga',
  MT: 'Europe/Malta',
  MX: `
    America/Bahia_Banderas America/Cancun America/Chihuahua America/Ciudad_Juarez America/Hermosillo America/Matamoros
    America/Mazatlan America/Merida America/Mexico_City America/Monterrey America/Ojinaga America/Santa_Isabel
    America/Tijuana`,
  NL: 'Europe/Amsterdam',
  NO: 'Europe/Oslo',
  NZ: 'Pacific/Auckland Pacific/Chatham',
  PL: 'Europe/Warsaw',
  PT: 'Atlantic/Azores Atlantic/Madeira Europe/Lisbon',
  RO: 'Europe/Bucharest',
  SE: 'Europe/Stockholm',
  SI: 'Europe/Ljubljana',
  SK: 'Europe/Bratislava',
  US: `
    America/Adak America/Anchorage America/Boise America/Chicago America/Denver America/Detroit
    America/Indiana/Indianapolis America/Indiana/Knox America/Indiana/Marengo America/Indiana/Petersburg
    America/Indiana/Tell_City America/Indiana/Vevay America/Indiana/Vincennes America/Indiana/Winamac America/Indianapolis
    America/Juneau America/Kentucky/Louisville America/Kentucky/Monticello America/Los_Angeles America/Louisville
    America/Menominee America/Metlakatla America/New_York America/Nome America/North_Dakota/Beulah
    America/North_Dakota/Center America/North_Dakota/New_Salem America/Phoenix America/Sitka America/Yakutat
    Pacific/Honolulu`,
}

/** What the browser says of the person. */
const device = () => ({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, languages: navigator.languages })

/**
 * The country of the device's time zone: many a browser in Germany is set to American English, and the foods are what
 * the shops there have. In a time zone of none that has foods, the first of the browser's languages that has some
 * ("en-GB": GB, "fr": FR). With neither: the United States, as the generic foods' names are then English like the app;
 * Germany for German.
 */
export function suggestedCountry({ timeZone, languages }: { timeZone: string; languages: readonly string[] } = device()) {
  const here = foodCountries.find(({ code }) => timeZones[code].trim().split(/\s+/).includes(timeZone))
  if (here) return here.code
  const regions = languages.flatMap((language) => {
    try {
      return new Intl.Locale(language).maximize().region ?? []
    } catch {
      return []
    }
  })
  const known = regions.find((region) => foodCountries.some(({ code }) => code === region))
  return known ?? (localeFromLanguages(languages) === 'de-DE' ? 'DE' : 'US')
}
