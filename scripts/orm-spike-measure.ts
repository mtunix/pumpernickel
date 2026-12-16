// Start-up time, memory and request times of the server, for several checkouts side by side on the same data (Linux:
// reads /proc): first made to measure the ORM against the code before it, kept to repeat that elsewhere, e.g. on a
// Raspberry Pi.
//   node scripts/orm-spike-measure.ts seed <port>
//     fills the database of a server running on <port> (started with RATE_LIMIT=off) through the API: two years of
//     weigh-ins, weekly waists, four diary entries a day, creatine. Seed with the old code, to also measure adopting.
//   node scripts/orm-spike-measure.ts measure <seeded.db> <runs> <name>=<checkout> [<name>=<checkout> …]
//     for each checkout (a directory with server/main.ts), on a fresh copy of seeded.db each run: the time from
//     starting node to the first 200 of /api/health, the RSS 1 s after that, the time of 100 weight requests (GET
//     /api/weights over 90 days, GET /api/weight/:date, PUT /api/weights/:date) and the RSS 1 s after them; medians.
//     The answers of the first run go to answers-<name>.txt next to seeded.db, for comparing (cmp).
import { spawn } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const day = (offset: number) => new Date(Date.UTC(2026, 11, 15) - offset * 86_400_000).toISOString().slice(0, 10)

async function seed(port: number) {
  let state = 42
  const random = () => (state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  async function send(method: string, path: string, body?: unknown) {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`)
    return res.status === 204 ? null : res.json()
  }
  const days = 730
  await send('PUT', '/api/profile', { validFrom: day(days), sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  let kg = 86
  for (let i = days; i >= 0; i--) {
    kg += (random() - 0.52) * 0.4
    if (random() < 0.85) await send('PUT', `/api/weights/${day(i)}`, { kg: Math.round(kg * 100) / 100 })
    if (i % 7 === 0)
      await send('PUT', `/api/waist/${day(i)}`, { cm: Math.round((kg + 6 + random()) * 10) / 10, ...(i % 28 === 0 && { neckCm: 39 }) })
    for (const meal of ['breakfast', 'lunch', 'dinner', 'snacks'])
      await send('POST', `/api/days/${day(i)}/diary`, {
        meal,
        quick: { name: meal, nutrients: { protein: 30, carbs: 60 + Math.round(random() * 40), fat: 20 } },
      })
  }
  const creatine = await send('POST', '/api/supplements', { name: 'Creatine', dose: 5, unit: 'g', waterKg: 1 })
  for (let i = 200; i >= 0; i--) await send('PUT', `/api/supplements/${creatine.id}/intake/${day(i)}`, {})
}

const rss = (pid: number) => Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))![1]) / 1024
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

async function once(checkout: string, dbFile: string, port: number, answers?: string[]) {
  const started = performance.now()
  const child = spawn(process.execPath, ['server/main.ts'], {
    cwd: checkout,
    env: { ...process.env, DB_PATH: dbFile, FOOD_IMPORT: 'off', RATE_LIMIT: 'off', PORT: String(port) },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  let exited = false
  child.on('exit', () => (exited = true))
  for (;;) {
    if (exited) throw new Error(`The server in ${checkout} stopped before answering.`)
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).status === 200) break
    } catch {
      // not listening yet
    }
    await sleep(5)
  }
  const startMs = performance.now() - started
  await sleep(1000)
  const rssStart = rss(child.pid!)
  const t = performance.now()
  for (let i = 0; i < 100; i++) {
    const put = i % 5 === 4
    const path = put ? `/api/weights/${day(i % 30)}` : i % 2 ? `/api/weight/${day(i)}` : `/api/weights?from=${day(i + 89)}&to=${day(i)}`
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: put ? 'PUT' : 'GET',
      headers: { 'content-type': 'application/json' },
      body: put ? JSON.stringify({ kg: 80 + i / 100 }) : undefined,
    })
    const text = await res.text()
    if (res.status !== 200) throw new Error(`${path}: ${res.status} ${text}`)
    answers?.push(`${path} ${text}`)
  }
  const requestsMs = performance.now() - t
  await sleep(1000)
  const rssAfter = rss(child.pid!)
  child.kill()
  await new Promise((done) => child.on('exit', done))
  return { startMs, rssStart, rssAfter, requestsMs }
}

async function measure(seededPath: string, runs: number, checkouts: string[]) {
  const seeded = resolve(seededPath) // the servers run in their checkouts
  const results = new Map<string, Awaited<ReturnType<typeof once>>[]>()
  let port = 4100
  for (let run = 0; run < runs; run++) {
    for (const spec of checkouts) {
      const [name, checkoutPath] = spec.split('=')
      const checkout = resolve(checkoutPath)
      const dir = mkdtempSync(join(dirname(seeded), 'measure-'))
      const dbFile = join(dir, 'training.db')
      copyFileSync(seeded, dbFile)
      const answers: string[] = []
      results.set(name, [...(results.get(name) ?? []), await once(checkout, dbFile, port++, run === 0 ? answers : undefined)])
      if (run === 0) writeFileSync(join(dirname(seeded), `answers-${name}.txt`), answers.join('\n'))
      rmSync(dir, { recursive: true, force: true })
    }
  }
  for (const [name, list] of results) {
    const m = (key: keyof (typeof list)[number]) => median(list.map((result) => result[key]))
    const starts = list.map((result) => result.startMs.toFixed(0)).join(', ')
    console.log(
      `${name}: start ${m('startMs').toFixed(0)} ms (${starts}), RSS ${m('rssStart').toFixed(1)} MB, ` +
        `after 100 requests ${m('rssAfter').toFixed(1)} MB, the 100 requests ${m('requestsMs').toFixed(0)} ms`,
    )
  }
}

const [command, ...args] = process.argv.slice(2)
if (command === 'seed') await seed(Number(args[0]))
else if (command === 'measure') await measure(args[0], Number(args[1]), args.slice(2))
else {
  console.error('Usage: node scripts/orm-spike-measure.ts seed <port> | measure <seeded.db> <runs> <name>=<checkout>…')
  process.exitCode = 1
}
