// The exercise figures, for who makes them (docs/reference/figure.md):
//   node scripts/figure.ts check [<exercise id> …] [--steps 12]
// says of each exercise (default: all) what couldn't be so for real (client/training/figure/check.ts); exit 1 if any.
//   node scripts/figure.ts shot <out.png> <cell> … [--dark] [--size 480]
// photographs exercises, three cells a row: a cell is <exercise id>[@t[,yaw[,pitch[,zoom[,x[,y]]]]]], e.g. push-up@1,90 or
// plank@0,,,3,0.7,0.3 (zoomed 3 times, the middle at 70 % across and 30 % down). Left out: t 0, the exercise's own look.
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { check } from '../client/training/figure/check.ts'
import type { Move } from '../client/training/figure/types.ts'

// Each file of movements on its own, so one that is being written doesn't stop the others.
const folder = path.join(import.meta.dirname, '../client/training/figure')
const moves: Record<string, Move> = {}
const fileOf: Record<string, string> = {}
for (const name of readdirSync(path.join(folder, 'moves')).filter((name) => /^[a-z]+\.ts$/.test(name))) {
  const file = path.join(folder, 'moves', name)
  try {
    for (const group of Object.values((await import(file)) as Record<string, unknown>))
      for (const [id, move] of Object.entries((group as Record<string, Move>) ?? {}))
        if (typeof move?.pose === 'function') [moves[id], fileOf[id]] = [move, file]
  } catch (error) {
    console.error(`(${name} can't be read: ${(error as Error).message.split('\n')[0]})`)
  }
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    steps: { type: 'string', default: '8' },
    dark: { type: 'boolean', default: false },
    size: { type: 'string', default: '480' },
    notes: { type: 'boolean', default: false },
    alone: { type: 'boolean', default: false }, // (one of several processes: see below)
  },
})
const [command, ...rest] = positionals
const unknown = (id: string) => {
  console.error(`No figure for “${id}”`)
  process.exit(2)
}

if (command === 'check') {
  const ids = rest.length ? rest : Object.keys(moves)
  for (const id of ids) if (!moves[id]) unknown(id)
  const crew = values.alone ? 1 : Math.min(4, Math.ceil(availableParallelism() / 2), Math.ceil(ids.length / 6))
  if (crew > 1) {
    // A check takes a second or more: several processes share a long list.
    const shares = Array.from({ length: crew }, (_, n) => ids.filter((_, i) => i % crew === n))
    const options = ['--steps', values.steps, ...(values.notes ? ['--notes'] : [])]
    const codes = await Promise.all(
      shares.map(
        (share) =>
          new Promise<number>((done) =>
            spawn(process.execPath, [import.meta.filename, 'check', ...share, '--alone', ...options], { stdio: 'inherit' }).on('exit', (code) =>
              done(code ?? 1),
            ),
          ),
      ),
    )
    process.exitCode = Math.max(...codes)
  } else {
    for (const id of ids) {
      const { problems, notes } = check(moves[id], { steps: Number(values.steps) })
      if (problems.length) process.exitCode = 1
      // (in one piece, so that the lines of several processes don't mix)
      console.log(
        [`${problems.length ? '✗' : '✓'} ${id}`, ...problems.map((text) => `    ${text}`), ...(values.notes ? notes.map((text) => `    · ${text}`) : [])].join(
          '\n',
        ),
      )
    }
  }
} else if (command === 'shot') {
  const [out, ...cells] = rest
  const list = cells.map((cell) => {
    const [id, look = ''] = cell.split('@')
    if (!moves[id]) unknown(id)
    const [t, yaw, pitch, zoom, x, y] = look.split(',').map((v) => (v === '' ? undefined : Number(v)))
    return { id, t: t ?? 0, yaw, pitch, zoom, centre: [x ?? 0.5, y ?? 0.5] }
  })
  writeFileSync(out, await photograph(list, Number(values.size), values.dark))
} else {
  console.error('Usage: node scripts/figure.ts check [id …] [--steps n] [--notes] | shot <out.png> <id[@t,yaw,pitch,zoom,x,y]> … [--dark] [--size n]')
  process.exitCode = 2
}

async function photograph(list: { id: string }[], size: number, dark: boolean) {
  const { rolldown } = await import('rolldown')
  const files = [...new Set(list.map(({ id }) => fileOf[id]))]
  const entry = 'virtual:figure'
  const bundle = await rolldown({
    input: entry,
    plugins: [
      {
        name: 'entry',
        resolveId: (id: string) => (id === entry ? id : null),
        load: (id: string) =>
          id === entry
            ? [
                ...['render', 'figure', 'mesh', 'colors'].map((name) => `export * from ${JSON.stringify(path.join(folder, `${name}.ts`))}`),
                ...files.map((file, i) => `import * as m${i} from ${JSON.stringify(file)}`),
                `export const moves = Object.assign({}, ...[${files.map((_, i) => `m${i}`)}].flatMap((m) => Object.values(m)))`,
              ].join('\n')
            : null,
      },
    ],
  })
  const { output } = await bundle.generate({ format: 'iife', name: 'Figures' })
  const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist'] })
  try {
    const page = await browser.newPage({ viewport: { width: size * 3, height: size } })
    page.on('pageerror', (error) => console.error(error.message))
    page.on('console', (message) => console.log(message.text()))
    await page.setContent(
      `<body style="margin:0;display:grid;grid-template-columns:repeat(3,${size}px);background:${dark ? '#2b2118' : '#f3ece1'}"><script>${output[0].code.replaceAll('</script', '<\\/script')}</script>`,
    )
    await page.evaluate(
      `(() => {
        const [list, size, dark] = ${JSON.stringify([list, size, dark])}
        const F = Figures
        const canvas = document.createElement('canvas')
        const renderer = new F.Renderer(canvas)
        for (const { id, t, yaw, pitch, zoom, centre } of list) {
          const move = F.moves[id]
          const keys = F.keysOf(move)
          const figure = F.figureOf(move)
          renderer.show(figure, keys)
          renderer.pose(0, figure.places)
          for (const i of new Set([Math.floor(t * keys), Math.ceil(t * keys)])) if (i) renderer.pose(i, F.build(move.pose(i / keys)).places)
          renderer.draw(t, { yaw: yaw ?? move.yaw, pitch: pitch ?? move.pitch ?? 12, zoom, centre }, size, size * 0.85, 2, F.figureColors[dark ? 'dark' : 'light'])
          const cell = document.createElement('canvas')
          cell.width = canvas.width
          cell.height = canvas.height
          cell.style.width = size + 'px'
          cell.getContext('2d').drawImage(canvas, 0, 0)
          document.body.append(cell)
        }
      })()`,
    )
    return await page.screenshot({ fullPage: true })
  } finally {
    await browser.close()
  }
}
