// The backup file and the way back in real browsers (docs/reference/standalone.md, "Backup and restore"): the browser's
// own files, the built worker, the file picker, downloads and tabs. What can go wrong in a restore: ../backup.test.ts.
import type { Page } from '@playwright/test'
import { Worker } from 'node:worker_threads'
import { readFile } from 'node:fs/promises'
import { expect, food, newBrowser, skipSetup, test, typeFood } from './browsers.ts'
import { stoppingWorkers } from './stopping.ts'

async function eat(page: Page, name: string) {
  await (await typeFood(page, name)).add()
  await expect(food(page, name)).toBeVisible()
}

/** Taps button and answers with the path of the file it saves. */
async function saved(page: Page, button: string, name: RegExp) {
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: button }).click()
  const file = await downloading
  expect(file.suggestedFilename()).toMatch(name)
  return (await file.path())!
}

/** The app with one food logged, and the backup of that. */
async function withBackup(page: Page) {
  await page.goto('./')
  await skipSetup(page)
  await eat(page, 'Soup')
  await page.goto('./more/data')
  const file = await saved(page, 'Save a backup', /^pumpernickel-\d{4}-\d\d-\d\d\.db$/)
  await expect(page.getByText(/^Last backup: /)).toBeVisible()
  return file
}

/** Chooses the file and taps Restore, once more where it asks. */
async function restore(page: Page, file: string, { asks = true } = {}) {
  await page.getByLabel('Backup file (.db)').setInputFiles(file)
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  if (asks) await page.getByRole('alertdialog').getByRole('button', { name: 'Restore' }).click()
}

test('a backup opens on a server, and brings the data back in every tab, and in a new browser', async ({ page, context, engine, baseURL }) => {
  const file = await withBackup(page)

  // The server itself, on the file as it is
  const server = new Worker(new URL('../testing/the-server.ts', import.meta.url), { workerData: { file }, execArgv: [] })
  const { port } = await new Promise<{ port: number }>((resolve, reject) => server.once('message', resolve).once('error', reject))
  const { diary_entries } = await (await fetch(`http://127.0.0.1:${port}/api/export.json`)).json()
  await server.terminate()
  expect(diary_entries).toEqual([expect.objectContaining({ name: 'Soup' })])

  // In place of what was logged since, asked for by the tab without the database; the other one has something half typed
  await page.goto('./')
  await eat(page, 'Bread')
  const second = await context.newPage()
  await second.goto('./more/data')
  await typeFood(page, 'Cheese')
  await restore(second, file)
  await expect(food(second, 'Soup')).toBeVisible()
  await expect(food(second, 'Bread')).toBeHidden()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(food(page, 'Soup')).toBeVisible()
  await expect(food(page, 'Bread')).toBeHidden()
  await eat(page, 'Apple')
  await page.reload()
  await expect(food(page, 'Apple')).toBeVisible()
  await expect(food(page, 'Bread')).toBeHidden()

  // From the setup of a new browser
  const other = await newBrowser(engine, baseURL)
  const first = other.context.pages()[0] ?? (await other.context.newPage())
  await first.goto('./')
  await first.getByRole('button', { name: 'I have a backup' }).click()
  await restore(first, file, { asks: false })
  await expect(food(first, 'Soup')).toBeVisible()
  await other.close()
})

test('the tab with the database closed in the middle of a restore: all of the old data; asked for by another tab, that one does it', async ({
  page,
  context,
}) => {
  const stopAt = await stoppingWorkers(context)
  const file = await withBackup(page)
  await page.goto('./')
  await eat(page, 'Bread')

  // (Of some 500: while the journal is begun, while it is written, while the database is.)
  let tab = page
  for (const nth of [3, 150, 400]) {
    await tab.goto('./more/data')
    const stopped = await stopAt(tab, nth)
    await restore(tab, file)
    expect(await stopped()).toBe(true)
    const next = await context.newPage()
    await tab.close()
    await next.goto('./')
    await expect(food(next, 'Soup')).toBeVisible()
    await expect(food(next, 'Bread')).toBeVisible()
    tab = next
  }

  const asking = await context.newPage()
  await asking.goto('./more/data')
  const stopped = await stopAt(asking, 400)
  await restore(asking, file)
  expect(await stopped()).toBe(true)
  await tab.close()
  await expect(food(asking, 'Soup')).toBeVisible()
  await expect(food(asking, 'Bread')).toBeHidden()
})

test('a damaged database: its copy saved, then a backup restored in its place', async ({ page }) => {
  const file = await withBackup(page)
  await page.goto('./icons/icon.svg') // (the app is not open there, and holds no file)
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const pool = await (await navigator.storage.getDirectory()).getDirectoryHandle('.pumpernickel')
        const folder = await pool.getDirectoryHandle('.opaque')
        for await (const entry of (folder as unknown as { values: () => AsyncIterable<FileSystemFileHandle> }).values()) {
          if (!(await (await entry.getFile()).slice(0, 20).text()).startsWith('/training.db\0')) continue
          try {
            const writing = await entry.createWritable({ keepExistingData: true })
            await writing.write({ type: 'write', position: 4096, data: 'not a database any more' })
            await writing.close()
            return 'damaged'
          } catch (error) {
            return String(error)
          }
        }
        return 'no database'
      }),
    )
    .toBe('damaged')

  await page.goto('./')
  await expect(page.getByRole('region', { name: "Pumpernickel can't start" })).toBeVisible()
  const copy = await saved(page, 'Save a copy of your data', /^pumpernickel-copy-\d{4}-\d\d-\d\d\.db$/)
  const bytes = await readFile(copy)
  expect(bytes.subarray(0, 23).toString()).toBe('not a database any more')
  expect(bytes.includes('Soup')).toBe(true)
  await restore(page, file)
  await expect(food(page, 'Soup')).toBeVisible()
})
