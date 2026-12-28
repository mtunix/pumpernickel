// Barcode scanning without the camera: the detector (the browser's BarcodeDetector, else zxing-wasm), reading
// a code twice before trusting it, and what to do with the lookup's answer. The camera view is BarcodeScanner.tsx.
import type { FoodItem } from '../diary-types.ts'
import { standalone } from '../../common/standalone.ts'
import { getT } from '../../i18n/index.ts'
import { request } from '../../offline/http.ts'
import { offlineBarcode } from '../../offline/local-data.ts'

/** What the scanner looks for (names of the BarcodeDetector API). */
export const barcodeFormats = ['ean_13', 'ean_8', 'upc_a', 'upc_e']

export type DetectedBarcode = { rawValue: string; format: string }
export type Detector = { detect: (video: HTMLVideoElement) => Promise<DetectedBarcode[]> }

type NativeDetector = {
  new (options: { formats: string[] }): Detector
  getSupportedFormats(): Promise<string[]>
}

/**
 * The browser's BarcodeDetector when it reads EAN/UPC (Chrome on Android); otherwise zxing-wasm, loaded only
 * then (its wasm file is served by the app itself, see zxing-detector.ts).
 */
export async function createDetector(): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: NativeDetector }).BarcodeDetector
  if (Native) {
    const supported = await Native.getSupportedFormats().catch(() => [] as string[])
    const formats = barcodeFormats.filter((format) => supported.includes(format))
    if (formats.length) return new Native({ formats })
  }
  const { zxingDetector } = await import('./zxing-detector.ts')
  return zxingDetector()
}

/** UPC-E (8 digits, zeros left out) → the UPC-A it stands for, so it is found like the printed product's code. */
export function upcEToUpcA(code: string) {
  if (!/^[01]\d{7}$/.test(code)) return code
  const [system, d1, d2, d3, d4, d5, last, check] = code
  const middle =
    last <= '2'
      ? `${d1}${d2}${last}0000${d3}${d4}${d5}`
      : last === '3'
        ? `${d1}${d2}${d3}00000${d4}${d5}`
        : last === '4'
          ? `${d1}${d2}${d3}${d4}00000${d5}`
          : `${d1}${d2}${d3}${d4}${d5}0000${last}`
  return `${system}${middle}${check}`
}

/** The digits of a detected code (UPC-E expanded), or null for anything that is no EAN/UPC. */
export function codeOf(barcode: DetectedBarcode) {
  const value = barcode.rawValue.trim()
  if (!/^\d{8,14}$/.test(value)) return null
  return barcode.format.toLowerCase().replace(/[-_]/g, '') === 'upce' ? upcEToUpcA(value) : value
}

/** Accepts a code only when it was read twice in a row (a blurry frame can be read wrong once). */
export function twiceInARow() {
  let last: string | null = null
  return {
    read(code: string) {
      const confirmed = code === last
      last = code
      return confirmed
    },
    reset() {
      last = null
    },
  }
}

/** What to do after a scan: log the food, create it with the barcode filled in, or say what failed (and retry). */
export type ScanOutcome = { action: 'pick'; food: FoodItem } | { action: 'create'; message: string } | { action: 'retry'; message: string }

/** The answer of GET /api/foods/barcode/:code → what to do. */
export function scanOutcome(status: number, body: { error?: string; liveError?: string | null } | FoodItem): ScanOutcome {
  if (status === 200) return { action: 'pick', food: body as FoodItem }
  const t = getT().barcode
  const answer = body as { error?: string; liveError?: string | null }
  if (status === 404 && !answer.liveError) return { action: 'create', message: t.notFound }
  if (status === 404) {
    const unavailable = standalone ? getT().standalone.unreachable : t.liveErrors.unavailable
    return {
      action: 'retry',
      message: `${t.notInFoods} ${answer.liveError === 'unavailable' ? unavailable : (t.liveErrors[answer.liveError!] ?? unavailable)}`,
    }
  }
  return { action: 'retry', message: answer.error ?? t.failed(status) }
}

/**
 * Your foods → foods.db → live Open Food Facts (see server/food-data/foods.routes.ts). Offline, or with the server not
 * there (no answer in time, only the proxy's): your saved foods only.
 */
export async function lookupBarcode(code: string): Promise<ScanOutcome> {
  try {
    const response = await request('GET', `/api/foods/barcode/${encodeURIComponent(code)}`)
    // (a refusal without JSON is said by its status; a food's answer cut off half way is no food)
    return scanOutcome(response.status, response.ok ? await response.json() : await response.json().catch(() => ({})))
  } catch {
    const food = await offlineBarcode(code)
    if (food) return { action: 'pick', food }
    return { action: 'retry', message: getT().barcode.offline }
  }
}
