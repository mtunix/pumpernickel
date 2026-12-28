// The site's list of food packs as web servers answer for it (site.ts).
import { manifest } from './site.ts'

beforeEach(() => void vi.stubGlobal('self', { location: { origin: 'http://site' } }))
const asked = (response: () => Response) => manifest((async () => response()) as unknown as typeof fetch)

test('read whatever type the web server says it is; its page for what it has not, or a 404, is no list', async () => {
  const list = { format: 1, made: '2026-12-28', packs: [] }
  const type = (value: string) => ({ headers: { 'Content-Type': value } })
  expect(await asked(() => new Response(JSON.stringify(list), type('application/octet-stream')))).toEqual(list)
  await expect(asked(() => new Response('<!doctype html>', type('text/html')))).rejects.toMatchObject({ problem: 'gone' })
  await expect(asked(() => new Response('{}', { status: 404 }))).rejects.toMatchObject({ problem: 'gone' })
  await expect(
    asked(() => {
      throw new TypeError('Failed to fetch')
    }),
  ).rejects.toMatchObject({ problem: 'offline' })
})
