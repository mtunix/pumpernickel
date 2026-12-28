// What the app without a server says about its food packs (GET /api/foods/packs, standalone/foods/routes.ts), as
// More → Data and the setup show it (client/food-data/FoodPacks.tsx).
import type { RefSource } from './item.ts'

/** Why a download or a fill ended without its foods. */
export type PackProblem =
  | 'offline' // the site didn't answer
  | 'gone' // it no longer has the file, or never had one
  | 'cutOff' // the download ended early, or nothing came for a while
  | 'damaged' // not the file the list names (its checksum)
  | 'noRoom' // the browser lets the app write no more
  | 'interrupted' // the app was closed meanwhile
  | 'newer' // made for a later version of the app
  | 'other'

/** A pack in words for a person: how many foods, from when (YYYY-MM-DD). */
export type PackShown = { source: RefSource; foods: number; made: string }

export type FoodPacksStatus = {
  country: { code: string; name: string; generic: 'bls' | 'usda' | null }
  /** The country's generic foods and its products in use; null: not there. */
  generic: PackShown | null
  products: PackShown | null
  /** The country's products as the site offers them: bytes to download, room they take here; null: none known. */
  offer: (PackShown & { bytes: number; room: number }) | null
  /** The site's list of packs: being read for the first time, read (now or earlier), or not to be had. */
  list: 'reading' | 'read' | PackProblem
  /** The offer is newer than the products in use. */
  update: boolean
  running: PackWork | null
  /** How the last try ended, until the next. */
  failed: { what: PackWork['what']; problem: PackProblem } | null
}

/** What is being done: the generic foods or the products fetched and filled in, or the products taken out. */
export type PackWork = {
  what: 'generic' | 'products' | 'removal'
  step: 'download' | 'fill' | 'index'
  /** Bytes of a download, foods of a fill; total 0: not known. */
  done: number
  total: number
}
