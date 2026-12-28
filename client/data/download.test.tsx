// The downloads without a server (download.ts), where the page has to make the files itself.
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setTransport } from '../offline/http.ts'
import { DownloadCard } from './DataPage.tsx'

vi.mock('../common/standalone.ts', () => ({ standalone: true }))

test('a download is asked for as every request, and saved under the name the answer gives', async () => {
  onTestFinished(() => setTransport((url, init) => fetch(url, init)))
  const asked: string[] = []
  setTransport(async (url) => {
    asked.push(url)
    if (url === '/api/export.csv') return Response.json({ error: 'Not now.' }, { status: 500 })
    return new Response('{"all":true}', { headers: { 'Content-Disposition': 'attachment; filename=training-2026-12-28.json' } })
  })
  const files: Blob[] = []
  Object.assign(URL, { createObjectURL: (file: Blob) => `blob:test/${files.push(file)}`, revokeObjectURL: () => {} })
  const saved: string[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push(`${this.download} from ${this.href}`)
  })

  render(<DownloadCard />)
  await userEvent.click(screen.getByRole('link', { name: 'All data (JSON)' }))
  await vi.waitFor(() => expect(saved).toEqual(['training-2026-12-28.json from blob:test/1']))
  expect(files[0].size).toBe('{"all":true}'.length)

  await userEvent.click(screen.getByRole('link', { name: 'Logged sets (CSV)' }))
  expect(await screen.findByText('Not now.')).toBeVisible()
  expect(asked).toEqual(['/api/export.json', '/api/export.csv'])
})
