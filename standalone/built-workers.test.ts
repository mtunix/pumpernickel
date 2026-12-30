// The files the build makes of the workers (vite.config.ts), as a browser loads them.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { build, type Rolldown } from 'vite'

test("no file imports a worker's first one: Safari on an iPhone runs it a second time then, and two starts want the one database", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-workers-'))
  vi.stubEnv('FOOD_PACKS', join(dir, 'none'))
  onTestFinished(() => {
    vi.unstubAllEnvs()
    rmSync(dir, { recursive: true, force: true })
  })
  const { output } = (await build({
    configFile: join(import.meta.dirname, 'vite.config.ts'),
    logLevel: 'silent',
    build: { write: false, outDir: join(dir, 'out') },
  })) as Rolldown.RolldownOutput
  const files = output
    .filter(({ fileName }) => fileName.endsWith('.js'))
    .map((file) => [basename(file.fileName), String('code' in file ? file.code : file.source)])
  const first = files.map(([name]) => name).filter((name) => /worker-(?!parts-)[\w-]+\.js$/.test(name))
  expect(first).toContainEqual(expect.stringMatching(/^worker-/))
  expect(first).toContainEqual(expect.stringMatching(/^fill-worker-/))
  // (`new Worker(new URL(…))` names them as well: that is the one time each is run.)
  const importers = files.filter(([, code]) => first.some((name) => new RegExp(`(from|import)\\s*\\(?["'\`]\\./${name}["'\`]`).test(code)))
  expect(importers.map(([name]) => name)).toEqual([])
}, 60_000)
