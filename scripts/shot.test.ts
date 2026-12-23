import { resolve } from 'node:path'
import { photograph, shotOptions, type Tab } from './shot.ts'

test('a page and a file: signed in, the screen only, the file from here', () => {
  expect(shotOptions(['http://localhost:4123/training?date=2026-12-21', 'shots/training.png'])).toEqual({
    options: { url: 'http://localhost:4123/training?date=2026-12-21', out: resolve('shots/training.png'), fullPage: false, signedOut: false },
  })
})

test('--full-page and --signed-out, anywhere', () => {
  expect(shotOptions(['--full-page', 'http://localhost:4123/', '/tmp/x.png', '--signed-out'])).toMatchObject({
    options: { url: 'http://localhost:4123/', out: '/tmp/x.png', fullPage: true, signedOut: true },
  })
})

test.each([
  [[]],
  [['http://localhost:4123/training']],
  [['http://localhost:4123/training', 'a.png', 'b.png']],
  [['localhost:4123/training', 'a.png']],
  [['/training', 'a.png']],
  [['file:///etc/passwd', 'a.png']],
  [['http://localhost:4123/training', 'a.jpg']],
  [['http://localhost:4123/training', 'a.png', '--dark']],
])('not a page and a .png (%j): the usage, exit 2', (args) => {
  expect(shotOptions(args)).toMatchObject({ exit: 2, text: expect.stringContaining('Usage: node scripts/shot.ts') })
})

test('--help: the usage, exit 0', () => {
  expect(shotOptions(['--help'])).toMatchObject({ exit: 0, text: expect.stringContaining('Usage: node scripts/shot.ts') })
})

describe('the photograph', () => {
  /** A page that says one thing in its console as it loads, answers `status`, and fails its screenshot if asked. */
  function fakePage({ status = 200, screenshot = true } = {}) {
    const listeners: Record<string, (value: unknown) => void> = {}
    const shots: string[] = []
    const page = {
      on: (event: string, listener: (value: unknown) => void) => void (listeners[event] = listener),
      goto: async () => {
        listeners.console?.({
          type: () => 'error',
          text: () => 'Failed to load the plan',
          location: () => ({ url: 'http://localhost:4123/assets/app.js', lineNumber: 9 }),
        })
        return { ok: () => status < 400, status: () => status }
      },
      waitForLoadState: async () => {},
      waitForTimeout: async () => {},
      screenshot: async ({ path }: { path: string }) => {
        if (!screenshot) throw new Error('Target page, context or browser has been closed')
        shots.push(path)
      },
      url: () => 'http://localhost:4123/welcome',
    }
    return { page: page as unknown as Tab, shots }
  }
  const options = { url: 'http://localhost:4123/training', out: '/tmp/training.png', fullPage: false }
  const consoleSaid = 'Console (1, 1 errors):\n  console.error: Failed to load the plan (http://localhost:4123/assets/app.js:10)'

  test('taken: where it went, where the page ended up, and what its console said', async () => {
    const { page, shots } = fakePage()
    const printed: string[] = []
    await photograph(page, options, (line) => printed.push(line))
    expect(shots).toEqual(['/tmp/training.png'])
    expect(printed).toEqual(['Wrote /tmp/training.png', 'At: http://localhost:4123/welcome', consoleSaid])
  })

  test.each([
    ['the page answers an error', { status: 500 }, 'http://localhost:4123/training answered 500.'],
    ['the screenshot fails', { screenshot: false }, 'Target page, context or browser has been closed'],
  ])('%s: where the page ended up and its console all the same, then the error', async (_, fails, error) => {
    const { page } = fakePage(fails)
    const printed: string[] = []
    await expect(photograph(page, options, (line) => printed.push(line))).rejects.toThrow(error)
    expect(printed).toEqual(['At: http://localhost:4123/welcome', consoleSaid])
  })
})
