// Making a backup and restoring one, as the person sees it (BackupCard, BackupReminder, RestoreCard); what is in the
// file and how it takes the present data's place: standalone/backup.test.ts.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { showDataOf } from '../offline/person-data.ts'
import { type Backups, type Contents, setBackups } from './backup.ts'
import { BackupCard } from './BackupCard.tsx'
import { BackupReminder } from './BackupReminder.tsx'
import { RestoreCard } from './RestoreCard.tsx'

const file = new File(['the data'], 'pumpernickel-2026-12-28.db')
const holds = (contents: Partial<Contents> = {}): Contents => ({ days: 0, sets: 0, entries: 0, weighIns: 0, ...contents })
const old = { madeAt: '2026-11-12T12:00:00.000Z', newDays: 9, due: true }

/** Sets who makes the backups: with answers for this test, and kept, which notes when the person has the file. */
function withBackups(answers: Partial<Backups> = {}) {
  const kept = vi.fn(async () => {})
  const backups: Backups = {
    state: vi.fn(async () => (kept.mock.calls.length ? { madeAt: '2026-12-28T12:00:00.000Z', newDays: 0, due: false } : old)),
    make: vi.fn(async () => ({ file, kept })),
    look: async () => ({ file: holds(), here: holds() }),
    restore: vi.fn(async () => undefined),
    ...answers,
  }
  setBackups(backups)
  return { ...backups, kept }
}
afterEach(() => setBackups(undefined))

/** What the browser is told to download; with share: a phone, and what its share sheet does. */
function onDevice(share?: (data: { files: File[] }) => Promise<void>) {
  const downloads: string[] = []
  Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} })
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download)
  })
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: !!share && query === '(pointer: coarse)', addEventListener() {}, removeEventListener() {} }))
  Object.assign(navigator, { canShare: () => !!share, share })
  onTestFinished(() => {
    vi.unstubAllGlobals()
    Object.assign(navigator, { canShare: undefined, share: undefined })
  })
  return downloads
}

const save = () => userEvent.click(screen.getByRole('button', { name: 'Save a backup' }))

test('says when the last backup was, and saves another as a file', async () => {
  const downloads = onDevice()
  withBackups()
  render(<BackupCard />)
  expect(await screen.findByText('Last backup: 12 November 2026. 9 days logged since.')).toBeVisible()
  await save()
  expect(await screen.findByRole('status')).toHaveTextContent('Backup made: pumpernickel-2026-12-28.db. Check that the file is there')
  expect(downloads).toEqual(['pumpernickel-2026-12-28.db'])
  expect(await screen.findByText('Last backup: 28 December 2026.')).toBeVisible()
})

test('on a phone the file goes through the share sheet; closing it counts as no backup', async () => {
  const share = vi.fn<(data: { files: File[] }) => Promise<void>>().mockRejectedValueOnce(new DOMException('closed', 'AbortError')).mockResolvedValue()
  const downloads = onDevice(share)
  const { kept } = withBackups()
  render(<BackupCard />)
  await save()
  await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1))
  expect(kept).not.toHaveBeenCalled()
  await save()
  expect(await screen.findByRole('status')).toHaveTextContent('Backup made')
  expect(share).toHaveBeenLastCalledWith({ files: [file] })
  expect(kept).toHaveBeenCalledOnce()
  expect(downloads).toEqual([])
})

test('a phone that wants a tap right before its share sheet gets one, for the same file', async () => {
  const share = vi.fn<(data: { files: File[] }) => Promise<void>>().mockRejectedValueOnce(new DOMException('too late', 'NotAllowedError')).mockResolvedValue()
  onDevice(share)
  const { make } = withBackups()
  render(<BackupCard />)
  await save()
  await userEvent.click(await screen.findByRole('button', { name: 'Save the file' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Backup made')
  expect(make).toHaveBeenCalledOnce()
})

test('a backup that fails says so', async () => {
  onDevice()
  withBackups({ make: () => Promise.reject(new Error('out of memory')) })
  render(<BackupCard />)
  await save()
  expect(await screen.findByText("The backup couldn't be saved. (out of memory)")).toBeVisible()
})

test('Today reminds of a backup that is due; made, it says so in place of the reminder, until closed', async () => {
  onDevice()
  withBackups()
  render(<BackupReminder today="2026-12-28" />)
  const reminder = await screen.findByRole('region', { name: 'Time for a backup' })
  expect(reminder).toHaveTextContent('9 days since the last one on 12 November 2026')
  await save()
  // (Whether a download arrived, no browser says.)
  expect(await within(reminder).findByRole('status')).toHaveTextContent(/^Backup made: pumpernickel-2026-12-28\.db\. Check that the file is there/)
  expect(within(reminder).getByRole('button', { name: 'Save a backup' })).toBeDisabled() // (still there: nothing else comes under the finger)
  await userEvent.click(within(reminder).getByRole('button', { name: 'Close' }))
  expect(reminder).not.toBeInTheDocument()
})

test('put off, the reminder comes back after two weeks; without one due there is none', async () => {
  await showDataOf({ id: 'ann-id', username: 'ann', displayName: 'Ann', role: 'admin', auth: 'none', methods: [], hasPassword: false, hasPin: false })
  const { state } = withBackups()
  const { unmount } = render(<BackupReminder today="2026-12-28" />)
  await userEvent.click(await screen.findByRole('button', { name: 'Later' }))
  expect(screen.queryByRole('region')).not.toBeInTheDocument()
  unmount()
  const next = render(<BackupReminder today="2027-01-10" />)
  await vi.waitFor(() => expect(state).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('region')).not.toBeInTheDocument()
  next.unmount()
  const later = render(<BackupReminder today="2027-01-11" />)
  expect(await screen.findByRole('region', { name: 'Time for a backup' })).toBeVisible()
  later.unmount()

  const none = withBackups({ state: vi.fn(async () => ({ newDays: 3, due: false })) })
  render(<BackupReminder today="2027-01-11" />)
  await vi.waitFor(() => expect(none.state).toHaveBeenCalled())
  expect(screen.queryByRole('region')).not.toBeInTheDocument()
})

const choose = (chosen = file) => userEvent.upload(screen.getByLabelText('Backup file (.db)'), chosen)

test('a restore shows what is in the file next to what is here, warns of what goes, and asks before it replaces', async () => {
  const onRestored = vi.fn()
  const { restore } = withBackups({
    look: async () => ({
      file: holds({ madeAt: '2026-12-20T10:00:00.000Z', from: '2026-03-01', to: '2026-12-19', days: 240, sets: 1204, entries: 1, weighIns: 200 }),
      here: holds({ from: '2026-03-01', to: '2026-12-28', days: 1, sets: 1, entries: 12, weighIns: 1 }),
    }),
  })
  render(<RestoreCard onRestored={onRestored} />)
  await choose()
  const inFile = (await screen.findByText('In the file')).parentElement!
  expect(inFile).toHaveTextContent('1 Mar 2026 – 19 Dec 2026')
  expect(inFile).toHaveTextContent('240 days · 1,204 sets · 1 diary entry · 200 weigh-ins')
  expect(inFile).toHaveTextContent(/Made on 20 Dec 2026, \d\d:00/)
  expect(screen.getByText('Here now').parentElement).toHaveTextContent('1 day · 1 set · 12 diary entries · 1 weigh-in')
  expect(screen.getByText('What you logged here after 19 Dec 2026 is not in the file and will be gone.')).toBeVisible()

  await userEvent.click(screen.getByRole('button', { name: 'Restore' }))
  expect(restore).not.toHaveBeenCalled()
  await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Restore' }))
  await vi.waitFor(() => expect(onRestored).toHaveBeenCalledOnce())
  expect(restore).toHaveBeenCalledWith(file)
})

test('with nothing here yet, as in the setup, it restores without asking', async () => {
  const onRestored = vi.fn()
  withBackups({ look: async () => ({ file: holds({ from: '2026-12-19', to: '2026-12-19', days: 1 }), here: holds() }) })
  render(<RestoreCard onRestored={onRestored} />)
  await choose()
  expect((await screen.findByText('Here now')).parentElement).toHaveTextContent('Nothing logged')
  await userEvent.click(screen.getByRole('button', { name: 'Restore' }))
  await vi.waitFor(() => expect(onRestored).toHaveBeenCalledOnce())
})

test('the button does not move when the date of the last backup comes: a tap at that moment would miss it', async () => {
  let answer!: (state: Awaited<ReturnType<Backups['state']>>) => void
  withBackups({ state: () => new Promise((resolve) => (answer = resolve)) })
  render(<BackupCard />)
  const above = screen.getByRole('button', { name: 'Save a backup' }).previousElementSibling
  expect(above).not.toBeNull()
  answer({ newDays: 0, due: false })
  expect(await screen.findByText('No backup yet.')).toBe(above)
})

test('a file of another food country says what becomes of the foods here', async () => {
  const [germany, france] = [
    { code: 'DE', name: 'Germany' },
    { code: 'FR', name: 'France' },
  ]
  withBackups({ look: async () => ({ file: holds({ foodCountry: france }), here: holds({ foodCountry: germany }) }) })
  render(<RestoreCard />)
  await choose()
  expect(await screen.findByText(/^The food search changes to France\. Products downloaded for Germany are removed/)).toBeVisible()
})

test.each<[Awaited<ReturnType<Backups['look']>>, RegExp]>([
  [{ refused: 'people', people: 3 }, /holds the data of 3 people/],
  [{ refused: 'noRoom', bytes: 2_400_000 }, /not enough room on this device: this needs 2\.4 MB/],
])('a file that is refused says why, and there is nothing to restore: %o', async (answer, why) => {
  withBackups({ look: async () => answer })
  render(<RestoreCard />)
  await choose()
  expect(await screen.findByText(why)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument()
})

test('a restore that fails says that nothing changed, and shows no other data', async () => {
  const onRestored = vi.fn()
  withBackups({ restore: () => Promise.reject(new Error('No room left')) })
  render(<RestoreCard onRestored={onRestored} />)
  await choose()
  await userEvent.click(await screen.findByRole('button', { name: 'Restore' }))
  expect(await screen.findByText("The backup couldn't be restored. Your data is as it was. (No room left)")).toBeVisible()
  expect(onRestored).not.toHaveBeenCalled()
})
