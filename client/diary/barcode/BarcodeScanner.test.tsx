import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { DiaryMeals } from '../DiaryMeals.tsx'
import { FoodsPage } from '../FoodsPage.tsx'
import { startTestApi } from '../../testing/test-api.ts'
import { holdRequests } from '../../testing/test-requests.ts'

// jsdom has no camera and no video: getUserMedia, the stream, play() and readyState are faked, and the
// BarcodeDetector answers from a list of frames (the codes "seen" in each read).

function fakeCamera(options: { torch?: boolean; fail?: string } = {}) {
  const track = {
    stop: vi.fn(),
    getCapabilities: () => (options.torch ? { torch: true } : {}),
    applyConstraints: vi.fn(async () => {}),
  }
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
  const getUserMedia = vi.fn(async () => {
    if (options.fail) throw Object.assign(new Error(options.fail), { name: options.fail })
    return stream
  })
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
  return { track, getUserMedia }
}

function fakeDetector(frames: string[][]) {
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      static getSupportedFormats = async () => ['ean_13', 'ean_8', 'upc_a', 'upc_e']
      detect = async () => (frames.shift() ?? []).map((rawValue) => ({ rawValue, format: 'ean_13' }))
    },
  )
}

const readyState = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'readyState')!
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { get: () => 4, configurable: true })
})
afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(HTMLMediaElement.prototype, 'readyState', readyState)
  delete (navigator as { mediaDevices?: unknown }).mediaDevices
})

const skyr = { name: 'Skyr natur', unit: 'g', nutrients: { kcal: 60, protein: 11 }, portions: [{ name: 'Becher', amount: 450 }], barcodes: ['4056489000000'] }
const notFound = (async () => new Response(JSON.stringify({ status: 0 }), { status: 404 })) as typeof fetch

async function openScanner() {
  render(<DiaryMeals date="2026-11-10" onChange={() => {}} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add to Breakfast' }))
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Add to Breakfast' })).getByRole('button', { name: 'Scan barcode' }))
  return within(await screen.findByRole('dialog', { name: 'Scan barcode' }))
}

test('scan → the same code twice → your food in the amount step → logged; the camera is stopped', async () => {
  const api = startTestApi({ fetch: notFound })
  await api.post('/api/your-foods').send(skyr)
  const camera = fakeCamera()
  // a wrong read once, nothing, then the right code twice in a row
  fakeDetector([['4006040001341'], [], ['4056489000000'], ['4056489000000']])
  await openScanner()

  const amount = within(await screen.findByRole('form', { name: 'Amount' }))
  expect(amount.getByText('Skyr natur')).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'Scan barcode' })).not.toBeInTheDocument()
  expect(camera.track.stop).toHaveBeenCalled()
  expect(camera.getUserMedia).toHaveBeenCalledWith({ video: expect.objectContaining({ facingMode: { ideal: 'environment' } }), audio: false })

  await userEvent.click(amount.getByRole('button', { name: 'Add' }))
  expect(await within(await screen.findByRole('region', { name: 'Breakfast' })).findByText('Skyr natur')).toBeInTheDocument()
  // the wrong read was never looked up
  expect((await api.get('/api/your-foods')).body).toHaveLength(1)
})

test('not found → "Create food" with the barcode filled in', async () => {
  startTestApi({ fetch: notFound })
  fakeCamera()
  fakeDetector([['4000000000017'], ['4000000000017']])
  await openScanner()

  expect(await screen.findByText('Not found — create it. The barcode is filled in.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Create food' })).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Barcode 1' })).toHaveValue('4000000000017')
})

test('a product without kcal → "Create food" with what is known of it, and why; created, it is logged', async () => {
  const product = { code: '80012345', product_name: 'Gewürz', brands: 'Ostmann', nutriments: { proteins_100g: 3 } }
  startTestApi({ fetch: (async () => new Response(JSON.stringify({ status: 1, product }))) as typeof fetch })
  fakeCamera()
  fakeDetector([['80012345'], ['80012345']])
  await openScanner()

  expect(await screen.findByText("The food database doesn't know its kcal. Add them from the label.")).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Gewürz')
  expect(screen.getByRole('textbox', { name: 'Brand (optional)' })).toHaveValue('Ostmann')
  expect(screen.getByRole('textbox', { name: 'Protein (g)' })).toHaveValue('3')
  expect(screen.getByRole('textbox', { name: 'Barcode 1' })).toHaveValue('80012345')

  await userEvent.type(screen.getByRole('textbox', { name: 'kcal' }), '250')
  await userEvent.click(screen.getByRole('button', { name: 'Create and continue' }))
  await userEvent.click(within(await screen.findByRole('form', { name: 'Amount' })).getByRole('button', { name: 'Add' }))
  expect(await within(await screen.findByRole('region', { name: 'Breakfast' })).findByText('Gewürz')).toBeInTheDocument()
})

test('Open Food Facts unreachable → the message and Retry, which then finds the product', async () => {
  let calls = 0
  const flaky = (async () => {
    if (calls++ === 0) throw new Error('offline')
    const product = { code: '80012345', product_name: 'Pesto Genovese', brands: 'Barilla', nutriments: { 'energy-kcal_100g': 516 } }
    return new Response(JSON.stringify({ status: 1, product }))
  }) as typeof fetch
  startTestApi({ fetch: flaky })
  fakeCamera()
  fakeDetector([['80012345'], ['80012345']])
  const scanner = await openScanner()

  expect(await scanner.findByRole('alert')).toHaveTextContent("80012345: Not in your foods or the food database. Open Food Facts can't be reached right now.")
  await userEvent.click(scanner.getByRole('button', { name: 'Retry' }))
  expect(within(await screen.findByRole('form', { name: 'Amount' })).getByText('Pesto Genovese')).toBeInTheDocument()
})

test('after a failed lookup another barcode can be typed and looked up', async () => {
  const api = startTestApi() // Open Food Facts unreachable
  await api.post('/api/your-foods').send(skyr)
  fakeCamera()
  fakeDetector([['80012345'], ['80012345']])
  const scanner = await openScanner()
  await scanner.findByRole('button', { name: 'Retry' })
  await userEvent.type(scanner.getByRole('textbox', { name: 'Barcode' }), '4056489000000')
  await userEvent.click(scanner.getByRole('button', { name: 'Look up' }))
  expect(within(await screen.findByRole('form', { name: 'Amount' })).getByText('Skyr natur')).toBeInTheDocument()
})

test('closed while it looks up, the scanner leaves the sheet alone: what is typed meanwhile stays', async () => {
  const api = startTestApi({ fetch: notFound })
  await api.post('/api/your-foods').send(skyr)
  fakeCamera()
  fakeDetector([['4056489000000'], ['4056489000000']])
  const lookup = holdRequests((request) => request.startsWith('GET /api/foods/barcode/'))
  const scanner = await openScanner()
  await scanner.findByText('Looking up 4056489000000…')
  await userEvent.click(scanner.getByRole('button', { name: 'Close' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Quick add' }))
  await userEvent.type(within(await screen.findByRole('form', { name: 'Quick add' })).getByRole('textbox', { name: 'Name' }), 'Pizza')

  await lookup.release()
  expect(screen.getByDisplayValue('Pizza')).toBeInTheDocument()
})

test('camera access denied → says so; the barcode can be typed instead', async () => {
  const api = startTestApi({ fetch: notFound })
  await api.post('/api/your-foods').send(skyr)
  fakeCamera({ fail: 'NotAllowedError' })
  fakeDetector([])
  const scanner = await openScanner()

  expect(await scanner.findByRole('alert')).toHaveTextContent('Camera access was denied.')
  await userEvent.type(scanner.getByRole('textbox', { name: 'Barcode' }), '4056489000000')
  await userEvent.click(scanner.getByRole('button', { name: 'Look up' }))
  expect(within(await screen.findByRole('form', { name: 'Amount' })).getByText('Skyr natur')).toBeInTheDocument()
})

test('no camera API (not HTTPS) and the torch, when the camera has one', async () => {
  startTestApi()
  fakeDetector([])
  const scanner = await openScanner()
  expect(await scanner.findByRole('alert')).toHaveTextContent("This browser can't use the camera here (it needs HTTPS).")
  await userEvent.click(scanner.getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Scan barcode' })).not.toBeInTheDocument())

  const camera = fakeCamera({ torch: true })
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Add to Breakfast' })).getByRole('button', { name: 'Scan barcode' }))
  const again = within(await screen.findByRole('dialog', { name: 'Scan barcode' }))
  await userEvent.click(await again.findByRole('button', { name: 'Torch on' }))
  expect(camera.track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] })
  expect(again.getByRole('button', { name: 'Torch off' })).toHaveAttribute('aria-pressed', 'true')
})

test('the Scan button of the food form only fills in the barcode', async () => {
  startTestApi()
  fakeCamera()
  fakeDetector([['4056489000000'], ['4056489000000']])
  render(<FoodsPage />)
  await userEvent.click(await screen.findByRole('button', { name: /New food/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Scan' }))
  expect(await screen.findByRole('textbox', { name: 'Barcode 1' })).toHaveValue('4056489000000')
  expect(screen.queryByRole('dialog', { name: 'Scan barcode' })).not.toBeInTheDocument()
})
