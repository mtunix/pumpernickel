import { codeOf, createDetector, lookupBarcode, scanOutcome, twiceInARow, upcEToUpcA } from './barcode.ts'
import { keepForOffline } from '../../offline/local-data.ts'
import { startTestApi } from '../../testing/test-api.ts'

test('UPC-E is expanded to its UPC-A; other codes stay as they are', () => {
  expect(upcEToUpcA('04252614')).toBe('042100005264') // last digit 0–2
  expect(upcEToUpcA('01234531')).toBe('012300000451') // 3
  expect(upcEToUpcA('01234541')).toBe('012340000051') // 4
  expect(upcEToUpcA('01234565')).toBe('012345000065') // 5–9
  expect(codeOf({ rawValue: '04252614', format: 'upc_e' })).toBe('042100005264')
  expect(codeOf({ rawValue: '0042100005264', format: 'UPCE' })).toBe('0042100005264') // zxing expands it itself
  expect(codeOf({ rawValue: '96385074', format: 'ean_8' })).toBe('96385074')
  expect(codeOf({ rawValue: 'https://example.org', format: 'qr_code' })).toBeNull()
})

test('a code counts only when read twice in a row', () => {
  const confirm = twiceInARow()
  expect(['4006040001348', '4006040001341', '4006040001341'].map(confirm.read)).toEqual([false, false, true])
  confirm.reset()
  expect(confirm.read('4006040001341')).toBe(false)
})

test("the lookup's answer decides: log it, create it with the barcode, or show the error and retry", () => {
  const food = { id: 'off:1', name: 'Pesto' }
  expect(scanOutcome(200, food as never)).toEqual({ action: 'pick', food })
  expect(scanOutcome(404, { error: 'No product with this barcode.', liveError: null })).toEqual({
    action: 'create',
    message: 'Not found — create it. The barcode is filled in.',
  })
  expect(scanOutcome(404, { liveError: 'rateLimited' })).toEqual({
    action: 'retry',
    message: 'Not in your foods or the food database. Open Food Facts allows only a few lookups per minute. Try again in a minute.',
  })
  expect(scanOutcome(404, { liveError: 'timeout' }).action).toBe('retry')
  expect(scanOutcome(400, { error: 'A barcode has 4 to 14 digits.' })).toEqual({ action: 'retry', message: 'A barcode has 4 to 14 digits.' })
  expect(scanOutcome(502, {})).toEqual({ action: 'retry', message: 'The lookup failed (502). Try again.' })
})

test('lookupBarcode asks the API: your food, not found, Open Food Facts unreachable, no connection (your saved foods only)', async () => {
  const notFound = (async () => new Response(JSON.stringify({ status: 0 }), { status: 404 })) as typeof fetch
  const api = startTestApi({ fetch: notFound })
  await api.post('/api/your-foods').send({ name: 'Skyr', unit: 'g', nutrients: { kcal: 60 }, barcodes: ['4056489000000'] })
  expect(await lookupBarcode('4056489000000')).toMatchObject({ action: 'pick', food: { id: 'food:1', name: 'Skyr' } })
  expect(await lookupBarcode('4000000000000')).toMatchObject({ action: 'create' })

  startTestApi() // live OFF offline
  expect(await lookupBarcode('4000000000000')).toMatchObject({ action: 'retry', message: expect.stringMatching(/can't be reached/) })

  await api.get('/api/your-foods').then(({ body }) => keepForOffline('/api/your-foods', body)) // as api.get does online
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
  expect(await lookupBarcode('4000000000000')).toEqual({
    action: 'retry',
    message: "Offline: this barcode isn't one of your foods. The food database needs a connection.",
  })
  expect(await lookupBarcode('04056489000000')).toMatchObject({ action: 'pick', food: { name: 'Skyr' } }) // leading zero: the same code
})

test('the server restarting behind its proxy, or not answering: your saved foods, as offline', async () => {
  startTestApi()
  keepForOffline('/api/your-foods', [{ id: 'food:1', name: 'Skyr', barcodes: ['4056489000000'], archived: false }])
  let signal: AbortSignal | null | undefined
  vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
    signal = init?.signal
    return new Response('<html>Bad gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } })
  })
  expect(await lookupBarcode('4056489000000')).toMatchObject({ action: 'pick', food: { name: 'Skyr' } })
  expect(signal).toBeInstanceOf(AbortSignal) // it gives up after a while
})

test('an answer cut off half way is no food: your saved foods, as offline', async () => {
  startTestApi()
  vi.stubGlobal('fetch', async () => new Response('{"id":"food:1","name":"Sk', { status: 200, headers: { 'Content-Type': 'application/json' } }))
  keepForOffline('/api/your-foods', [{ id: 'food:1', name: 'Skyr', barcodes: ['4056489000000'], archived: false }])
  expect(await lookupBarcode('4056489000000')).toMatchObject({ action: 'pick', food: { name: 'Skyr' } })
  expect(await lookupBarcode('4000000000000')).toMatchObject({ action: 'retry' })
})

test("the browser's BarcodeDetector is used when it reads EAN/UPC", async () => {
  const made: string[][] = []
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['qr_code', 'ean_13', 'ean_8', 'upc_a']
      constructor(options: { formats: string[] }) {
        made.push(options.formats)
      }
      detect = async () => []
    },
  )
  await createDetector()
  expect(made).toEqual([['ean_13', 'ean_8', 'upc_a']])
})
