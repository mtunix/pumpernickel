// The food packs' tools in the browser (packs.ts says what each is for), and the food country it suggests.
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { foodCountries } from '../../server/food-data/countries.ts'
import type { PackProblem } from '../../shared/food-data/packs.ts'
import { localeFromLanguages } from '../../shared/locale.ts'
import { patiently, roomLeft } from '../open.ts'
import { FillError, type FillStep } from './fill.ts'
import type { PackTools } from './packs.ts'
import { manifest } from './site.ts'
import { foodsFiles, openFoodsFile, removeFoodsFile } from './sqlite.ts'
import { openStore } from './store.ts'

type Said = { step: FillStep } | { done: true } | { problem: PackProblem; message: string }

export async function browserTools(sqlite3: Sqlite3Static): Promise<Omit<PackTools, 'between'>> {
  return {
    store: await openStore(),
    manifest,
    fill(job, progress) {
      const worker = new Worker(new URL('./fill-worker.ts', import.meta.url), { type: 'module' })
      const done = new Promise<void>((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<Said>) => {
          if ('step' in data) progress(data.step)
          else if ('done' in data) resolve()
          else reject(new FillError(data.problem, new Error(data.message)))
        }
        worker.onerror = (event) => reject(new Error(event.message || 'The filling worker could not be loaded.'))
      })
      worker.postMessage(job)
      void done.catch(() => {}).finally(() => worker.terminate())
      return { done, stop: () => worker.terminate() }
    },
    databases: {
      // (The worker that filled it, or the page before this one, may hold it for a moment more.)
      open: (id) => patiently(() => openFoodsFile(sqlite3, id), { forMs: 2000 }),
      ids: foodsFiles,
      remove: removeFoodsFile,
    },
    room: roomLeft,
  }
}

/**
 * The food country the browser's languages suggest ("en-GB": GB, "fr": FR), until the person picks one. For one there
 * are no foods of: the United States, as the generic foods' names are then English like the app; Germany for German.
 */
export function suggestedCountry(languages: readonly string[] = navigator.languages) {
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
