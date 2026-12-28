import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Backups } from '../client/data/backup.ts'
import { WayOut } from './WayOut.tsx'

describe('the way out', () => {
  const downloads: string[] = []
  beforeEach(() => {
    downloads.length = 0
    Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download.replace(/\d{4}-\d\d-\d\d/, 'DATE'))
    })
  })
  const copy = () => userEvent.click(screen.getByRole('button', { name: 'Save a copy of your data' }))
  const restore = () => screen.queryByRole('region', { name: 'Restore a backup' })

  test('the data is saved as it is, with a change cut short; only then can a backup be restored', async () => {
    const [again, restored] = [vi.fn(), vi.fn(async () => undefined)]
    const contents = { days: 0, sets: 0, entries: 0, weighIns: 0 }
    const backups = { look: async () => ({ file: contents }), restore: restored } as unknown as Backups
    const saved = async () => ({ database: new Blob(['damaged']), journal: new Blob(['cut short']) })
    render(<WayOut onRestored={again} saved={saved} rescue={async () => backups} />)
    expect(restore()).not.toBeInTheDocument()
    await copy()
    expect(await screen.findByRole('status')).toHaveTextContent(/^Copy made: pumpernickel-copy-/)
    expect(downloads).toEqual(['pumpernickel-copy-DATE.db', 'pumpernickel-copy-DATE.db-journal'])

    expect(restore()).toBeInTheDocument()
    expect(screen.getByText(/^No backup\?.*delete this website's data/)).toBeVisible()
    await userEvent.upload(screen.getByLabelText('Backup file (.db)'), new File(['good'], 'pumpernickel.db'))
    await userEvent.click(await screen.findByRole('button', { name: 'Restore' }))
    await userEvent.click((await screen.findAllByRole('button', { name: 'Restore' })).at(-1)!)
    await vi.waitFor(() => expect(again).toHaveBeenCalled()) // (starts the app anew)
    expect(restored).toHaveBeenCalled()
  })

  test.each([
    ['nothing there', async () => undefined, 'There is nothing here that could be saved.'],
    ['not to be read', () => Promise.reject(new Error('gone')), "The copy couldn't be saved. (gone)"],
  ])('%s: no copy, so nothing that would replace the data', async (_name, saved, text) => {
    render(<WayOut onRestored={() => {}} saved={saved} rescue={async () => ({}) as Backups} />)
    await copy()
    expect(await screen.findByText(text)).toBeVisible()
    expect(restore()).not.toBeInTheDocument()
    expect(downloads).toEqual([])
  })

  test('the database open in another tab: a copy, but nothing that would replace it there', async () => {
    const saved = async () => ({ database: new Blob(['data']), journal: undefined })
    render(<WayOut onRestored={() => {}} saved={saved} rescue={() => Promise.reject(new Error('held'))} />)
    await copy()
    expect(await screen.findByText(/Another window of this browser has your data open/)).toBeVisible()
    expect(downloads).toEqual(['pumpernickel-copy-DATE.db'])
    expect(restore()).not.toBeInTheDocument()
  })
})
