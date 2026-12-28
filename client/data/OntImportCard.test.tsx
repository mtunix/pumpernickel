import { act, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { ontFixtureZip } from '../../server/import-ont/fixture-zip.ts'
import { DataPage } from './DataPage.tsx'
import { startTestApi } from '../testing/test-api.ts'

const exportFile = () => new File([ontFixtureZip()], 'opennutritracker-export.zip', { type: 'application/zip' })

// (A date of this year is shown without it.)
beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00') }))
afterEach(() => vi.useRealTimers())

test('shows a dry run of an ONT export, then imports it', async () => {
  const api = startTestApi()
  render(<DataPage />)

  await userEvent.upload(screen.getByLabelText('Export file (.zip)'), exportFile())
  const summary = await screen.findByRole('region', { name: 'Import summary' })
  expect(summary).toHaveTextContent('JSON export, 5 Oct – 7 Oct (ONT days start at 04:00)')
  expect(summary).toHaveTextContent('Diary: 9 new entries on 3 days. 2 new foods from your custom foods and recipes; 1 quick add')
  expect(summary).toHaveTextContent('Weights: 3 new weigh-ins.')
  expect(summary).toHaveTextContent('rowing machine (02080 → 02070)')
  expect(summary).toHaveTextContent('Daily goal on 7 Oct: 2,310 kcal, protein 150 g')
  expect((await api.get('/api/days/2026-10-05/diary')).body.totals.kcal).toBe(0) // nothing saved yet

  await userEvent.click(within(summary).getByRole('switch'))
  await userEvent.click(screen.getByRole('button', { name: 'Import' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Imported 9 diary entries, 2 foods, 3 weigh-ins and 3 activities; 3 days marked complete.')
  expect((await api.get('/api/days/2026-10-06/status')).body.complete).toBe(true)
})

test('dates of another year say it: an export is often years old', async () => {
  vi.setSystemTime(new Date('2027-01-02T12:00:00'))
  startTestApi()
  render(<DataPage />)
  await userEvent.upload(screen.getByLabelText('Export file (.zip)'), exportFile())
  const summary = await screen.findByRole('region', { name: 'Import summary' })
  expect(summary).toHaveTextContent('JSON export, 5 Oct 2026 – 7 Oct 2026')
  expect(summary).toHaveTextContent('Daily goal on 7 Oct 2026')
})

test('asks what to do with dates that already have entries', async () => {
  const api = startTestApi()
  await api.post('/api/days/2026-10-05/diary').send({ meal: 'lunch', quick: { name: 'Mine', nutrients: { kcal: 500 } } })
  render(<DataPage />)

  await userEvent.upload(screen.getByLabelText('Export file (.zip)'), exportFile())
  expect(await screen.findByText('Your own entries on 1 date: 5 Oct')).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Days with entries' }), 'Replace your entries')
  await userEvent.click(screen.getByRole('button', { name: 'Import' }))
  await screen.findByRole('status')
  const names = (await api.get('/api/days/2026-10-05/diary')).body.meals.flatMap((m: { entries: { name: string }[] }) => m.entries.map((e) => e.name))
  expect(names).not.toContain('Mine')
})

test('another file chosen while the first is still read: its summary, not the first one', async () => {
  startTestApi()
  const toApi = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const answer = toApi(url, init)
    if ((init?.body as File | undefined)?.name === 'notes.zip') await released
    return answer
  })
  render(<DataPage />)
  const field = screen.getByLabelText('Export file (.zip)')
  await userEvent.upload(field, new File(['hello'], 'notes.zip', { type: 'application/zip' }))
  await userEvent.upload(field, exportFile())
  expect(await screen.findByRole('region', { name: 'Import summary' })).toBeInTheDocument()
  release()
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect(screen.queryByText('This is not a zip file.')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Import' })).toBeEnabled()
})

test('says when the file is not an ONT export', async () => {
  startTestApi()
  render(<DataPage />)
  await userEvent.upload(screen.getByLabelText('Export file (.zip)'), new File(['hello'], 'notes.zip', { type: 'application/zip' }))
  expect(await screen.findByText('This is not a zip file.')).toBeInTheDocument()
})
