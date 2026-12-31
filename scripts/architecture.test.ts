// The import structure of the code (docs/reference/code.md, "Code"): read from the source files themselves, the way
// server/platform/raw-sql.test.ts reads them for SQL. Each check expects no violation and lists what it finds. A
// lasting exception is written into the check itself, with its reason (platform/'s list of tables; express in auth/
// and settings/request-locale.ts). There are no temporary ones: code that breaks a rule is changed until it holds.
// Test files and test helpers are exempt from every check but the cycles: they may reach anywhere to set up what they
// test.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { isTestCode } from './is-test-code.ts' // exempt from everything but the cycles

const root = path.join(import.meta.dirname, '..')
const sourceFolders = ['server', 'shared', 'client', 'scripts', 'mcp', 'e2e', 'standalone']

/**
 * The server's features, in their order (docs/reference/code.md, "Code", names it): each builds on those to its left
 * and never imports one to its right.
 */
const featureOrder = [
  'settings',
  'auth',
  'food-data',
  'diary',
  'supplements',
  'body',
  'training',
  'activities',
  'energy',
  'reminders',
  'import-ont',
  'setup',
  'export',
]

/** The composition files: they put the features together, so they may import every feature, and express. */
const compositionFiles = ['server/main.ts', 'server/app.ts', 'server/features.ts', 'server/cli.ts', 'server/db.ts', 'server/start.ts', 'server/entities.ts']

/** An import of a file (`to` its path from the repository's root) or of a package or builtin (`to` as written). */
type Import = { from: string; to: string; runtime: boolean }

function sourceFiles(dir: string): string[] {
  let entries
  try {
    entries = readdirSync(path.join(root, dir), { withFileTypes: true })
  } catch {
    return [] // a folder that doesn't exist (yet)
  }
  return entries.flatMap((entry) => {
    const file = `${dir}/${entry.name}`
    if (entry.isDirectory()) return entry.name === 'node_modules' || entry.name === 'fixtures' || entry.name === 'public' ? [] : sourceFiles(file)
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [file] : []
  })
}

const files = [...sourceFolders.flatMap(sourceFiles), ...readdirSync(root).filter((name) => /\.tsx?$/.test(name))]

// `import … from '…'`, `export … from '…'` (both possibly over several lines), `import '…'` and `import('…')`. An
// `import type` or `export type` runs nothing, so it is no runtime edge; neither is a lazy import('…'), which loads
// when called, not when the importing module loads.
const staticImport = /^[ \t]*(import|export)\s+(type\s+)?(?:(?:[\w$]+\s*,\s*)?(?:\{[^}]*\}|\*(?:\s+as\s+[\w$]+)?|[\w$]+)\s+from\s+)?'([^']+)'/gm
const lazyImport = /\bimport\(\s*'([^']+)'\s*\)/g

function resolve(from: string, specifier: string) {
  if (specifier.startsWith('@/')) return path.posix.join('client', specifier.slice(2))
  if (specifier.startsWith('.')) return path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier))
  return specifier // a package or a builtin ('express', 'node:fs')
}

const imports: Import[] = files.flatMap((from) => {
  const source = readFileSync(path.join(root, from), 'utf8')
  const found: Import[] = []
  for (const [, , type, specifier] of source.matchAll(staticImport)) found.push({ from, to: resolve(from, specifier), runtime: !type })
  for (const [, specifier] of source.matchAll(lazyImport)) found.push({ from, to: resolve(from, specifier), runtime: false })
  return found
})

/** The strongly connected parts of the runtime import graph with more than one file (Tarjan). */
function importCycles() {
  const known = new Set(files)
  const next = new Map(files.map((file) => [file, [] as string[]]))
  for (const { from, to, runtime } of imports) if (runtime && known.has(to)) next.get(from)!.push(to)
  const index = new Map<string, number>()
  const low = new Map<string, number>()
  const stack: string[] = []
  const onStack = new Set<string>()
  const cycles: string[][] = []
  const visit = (file: string) => {
    index.set(file, index.size)
    low.set(file, index.get(file)!)
    stack.push(file)
    onStack.add(file)
    for (const to of next.get(file)!) {
      if (!index.has(to)) {
        visit(to)
        low.set(file, Math.min(low.get(file)!, low.get(to)!))
      } else if (onStack.has(to)) low.set(file, Math.min(low.get(file)!, index.get(to)!))
    }
    if (low.get(file) === index.get(file)) {
      const part: string[] = []
      let member
      do {
        member = stack.pop()!
        onStack.delete(member)
        part.push(member)
      } while (member !== file)
      if (part.length > 1) cycles.push(part.sort())
    }
  }
  for (const file of files) if (!index.has(file)) visit(file)
  return cycles
}

test('the files it reads are the code, with their imports', () => {
  // Guards the reading itself: if these went missing, every check below would pass on nothing.
  expect(files).toContain('server/app.ts')
  expect(files).toContain('client/main.tsx')
  expect(files).toContain('e2e/app.ts')
  expect(files).toContain('mcp/server.ts')
  expect(imports).toContainEqual({ from: 'server/main.ts', to: 'server/app.ts', runtime: true })
  expect(imports).toContainEqual({ from: 'server/app.ts', to: 'express', runtime: true })
  expect(imports.some(({ runtime }) => !runtime)).toBe(true)
})

test('no module imports itself back, through any chain of imports', () => {
  expect(importCycles().map((files) => files.join(' → '))).toEqual([])
})

test('the client imports server code only from shared/', () => {
  const outside = imports.filter(({ from, to }) => from.startsWith('client/') && !isTestCode(from) && to.startsWith('server/'))
  expect(outside.map(({ from, to }) => `${from} → ${to}`)).toEqual([])
})

test('shared/ imports only shared/: no server or client code, no package, no builtin', () => {
  const outside = imports.filter(({ from, to }) => from.startsWith('shared/') && !isTestCode(from) && !to.startsWith('shared/'))
  expect(outside.map(({ from, to }) => `${from} → ${to}`)).toEqual([])
})

test("the library's how-to texts are only loaded when an info is opened, a chunk per language", () => {
  // (Type imports are no import at run time: how-to.de.ts takes its type from how-to.en.ts.)
  const loads = imports.filter(({ from, to }) => /^shared\/training\/library\/how-to\.\w+\.ts$/.test(to) && !isTestCode(from))
  expect(loads.filter(({ runtime }) => runtime).map(({ from, to }) => `${from} → ${to}`)).toEqual([])
  expect(new Set(loads.map(({ to }) => to)).size).toBe(2)
})

test("the exercise figure's movements and body are only loaded by its worker, off the page's thread", () => {
  const heavy = /^client\/training\/figure\/(moves|mesh|muscles|skeleton|stance|gear|figure|pace|check)(\.ts|\/)/
  const loads = imports.filter(({ from, to, runtime }) => runtime && heavy.test(to) && !heavy.test(from) && !isTestCode(from) && from.startsWith('client/'))
  expect([...new Set(loads.map(({ from }) => from))]).toEqual(['client/training/figure/poses.worker.ts'])
  expect(imports.filter(({ to }) => to === 'client/training/figure/poses.worker.ts').filter(({ runtime }) => runtime)).toEqual([])
})

test('mcp/ imports only mcp/, shared/ and packages', () => {
  // Type imports count too. The MCP adapter reaches the server through its HTTP API only, as any program with a token
  // does, so the API keeps one definition of each rule (what the routes check). Its tests are exempt, as everywhere:
  // the join test (server.test.ts) runs it against a real app, from server/testing/.
  const isAllowed = (to: string) => !sourceFolders.some((folder) => to.startsWith(`${folder}/`)) || to.startsWith('mcp/') || to.startsWith('shared/')
  const outside = imports.filter(({ from, to }) => from.startsWith('mcp/') && !isTestCode(from) && !isAllowed(to)).map(({ from, to }) => `${from} → ${to}`)
  expect([...new Set(outside)]).toEqual([])
})

test('nothing imports standalone/, the app without a server', () => {
  // It puts the server's features and the client together, as server/app.ts and client/main.tsx do for the app with
  // one; so it may import both, and neither may come to need it.
  expect(files).toContain('standalone/app.ts')
  const inwards = imports.filter(({ from, to }) => !from.startsWith('standalone/') && to.startsWith('standalone/'))
  expect(inwards.map(({ from, to }) => `${from} → ${to}`)).toEqual([])
})

test("localStorage is reached through client/common/person.ts only, which gives each key the app's own name", () => {
  // The app without a server may share its address, and so its storage, with other sites (docs/reference/standalone.md).
  const direct = /\b(localStorage|sessionStorage)\s*(\.|\[|\))/
  const found = files.filter(
    (file) =>
      /^(client|standalone)\//.test(file) &&
      !isTestCode(file) &&
      direct.test(readFileSync(path.join(root, file), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')),
  )
  expect(found).toEqual(['client/common/person.ts'])
})

test('platform/ imports only platform/, shared/ and packages', () => {
  // Type imports count too: this is about what platform/ knows, not only what it runs. The one lasting exception is
  // the list of entities: the ORM needs every feature's tables, and server/entities.ts is where they are put together.
  const isAllowed = (from: string, to: string) =>
    !/^(server|client|shared)\//.test(to) || // a package, a builtin, or a file outside the code (package.json)
    to.startsWith('server/platform/') ||
    to.startsWith('shared/') ||
    (from === 'server/platform/orm-options.ts' && to === 'server/entities.ts')
  const outside = imports
    .filter(({ from, to }) => from.startsWith('server/platform/') && !isTestCode(from) && !isAllowed(from, to))
    .map(({ from, to }) => `${from} → ${to}`)
  expect([...new Set(outside)]).toEqual([])
})

test('a feature imports only itself, the features to its left, platform/, shared/ and packages', () => {
  // Type imports count too, as for platform/: a type of a feature to the right is still a dependency on it. Not
  // allowed besides: a server file outside the features (the composition files and testing/).
  const featureOf = (file: string) => /^server\/([\w-]+)\//.exec(file)?.[1]
  const rank = (file: string) => featureOrder.indexOf(featureOf(file) ?? '')
  const isAllowed = (from: string, to: string) =>
    !/^(server|client|shared)\//.test(to) || // a package, a builtin, or a file outside the code (package.json)
    to.startsWith('server/platform/') ||
    to.startsWith('shared/') ||
    (rank(to) !== -1 && rank(to) <= rank(from))
  const outside = imports.filter(({ from, to }) => rank(from) !== -1 && !isTestCode(from) && !isAllowed(from, to)).map(({ from, to }) => `${from} → ${to}`)
  expect([...new Set(outside)]).toEqual([])
})

test("a feature reaches another only through its index.ts, which hands out the feature's own functions and types", () => {
  // Type imports count too, as in the order check. An index.ts holds nothing but re-exports of its own folder's files
  // (comments aside), and of its tables only the lists the export takes (…Tables): what another feature reads or
  // writes of them, it asks the owner's functions for.
  const featureOf = (file: string) => featureOrder.find((feature) => file.startsWith(`server/${feature}/`))
  const bypassing = imports
    .filter(
      ({ from, to }) => featureOf(from) && !isTestCode(from) && featureOf(to) && featureOf(to) !== featureOf(from) && to !== `server/${featureOf(to)}/index.ts`,
    )
    .map(({ from, to }) => `${from} → ${to}`)
  expect([...new Set(bypassing)]).toEqual([])

  const reExport = /^export\s+(type\s+)?\{([^}]*)\}\s+from\s+'\.\/([\w-]+\/)*[\w.-]+\.ts'$/
  const found: string[] = []
  for (const index of files.filter((file) => file === `server/${featureOf(file)}/index.ts`)) {
    const source = readFileSync(path.join(root, index), 'utf8').replace(/^\s*\/\/.*$/gm, '')
    const statements = source.match(/^export\b[^']*'[^']*'/gm) ?? []
    const rest = statements.reduce((left, statement) => left.replace(statement, ''), source).trim()
    if (rest) found.push(`${index}: ${rest}`)
    for (const statement of statements) {
      const names = reExport.exec(statement)?.[2]
      if (names === undefined) found.push(`${index}: ${statement}`)
      else if (statement.endsWith("'./entities.ts'"))
        for (const name of names.split(',').map((name) => name.trim().replace(/^type\s+/, '')))
          if (name && !name.endsWith('Tables')) found.push(`${index}: ${name}`)
    }
  }
  expect(found).toEqual([])
})

test('only routes files, platform/ and the composition files import express', () => {
  // Type imports count too: a module that takes a Request is HTTP code. Two lasting exceptions: auth/, whose sign-in
  // flows (sessions, CSRF, OIDC, passkeys, the guards) are HTTP through and through, so the feature is not split into
  // topics and routes; and settings/request-locale.ts, an Express middleware that reads the person's settings.
  const isAllowed = (file: string) =>
    file.endsWith('.routes.ts') ||
    file.startsWith('server/platform/') ||
    compositionFiles.includes(file) ||
    file.startsWith('server/auth/') ||
    file === 'server/settings/request-locale.ts'
  const found = [
    ...new Set(
      imports
        .filter(({ from, to }) => from.startsWith('server/') && !isTestCode(from) && /^express(-rate-limit)?$/.test(to) && !isAllowed(from))
        .map(({ from }) => from),
    ),
  ]
  expect(found).toEqual([])
})

test('a routes file reaches no table: its topic reads and writes them', () => {
  // Type imports count too: a route that knows a row's type knows the table. One lasting exception, as for express:
  // auth/, whose flows are not split into topics and routes.
  const found = imports.filter(
    ({ from, to }) => from.endsWith('.routes.ts') && !from.startsWith('server/auth/') && /^server\/([\w-]+\/)?entities\.ts$/.test(to),
  )
  expect(found.map(({ from, to }) => `${from} → ${to}`)).toEqual([])
})

/** What runs in the browser of the app without a server (standalone/serve.ts, app.ts), each file by the one that imports it. */
function reachedWithoutNode(entries: string[]) {
  const reached = new Map(entries.map((file) => [file, file]))
  for (const file of reached.keys())
    for (const { from, to, runtime } of imports) if (from === file && runtime && files.includes(to) && !reached.has(to)) reached.set(to, file)
  return reached
}

test('one thing after another: the code the app without a server runs starts no two at once', () => {
  // There a plain variable stands in for AsyncLocalStorage (standalone/turns.ts): two branches of a Promise.all, each
  // with a transaction or a locale of its own, would take each other's.
  const reached = [...reachedWithoutNode(['standalone/app.ts', 'standalone/database.ts']).keys()].filter((file) => /^(server|shared)\//.test(file))
  expect(reached).toContain('server/diary/diary.ts')
  const found = reached.filter((file) => /\bPromise\.(all|allSettled|any|race)\(/.test(readFileSync(path.join(root, file), 'utf8')))
  expect(found).toEqual([])
})

test('the features run without Node, as an app without a server needs them', () => {
  // The routes of the features, the tables, what every start does and SQLite's migrations load with nothing but the
  // ORM: what opens a file, a socket or a process is in files of its own, which the composition files hand in
  // (food-data/store.ts, platform/orm.ts, …). Only a server has the routes left out: signing in, the food import, the
  // ONT import (an upload unpacked on the disk) and the reminders (sent while nobody has the app open).
  const serverOnly = /^server\/(auth|import-ont|reminders)\/|^server\/food-data\/import-runner\.routes\.ts$/
  const entries = files.filter(
    (file) =>
      !isTestCode(file) &&
      ((/^server\/[\w-]+\/[\w-]+\.routes\.ts$/.test(file) && !serverOnly.test(file)) ||
        file.startsWith('server/migrations/sqlite/') ||
        [
          'standalone/app.ts',
          'standalone/serve.ts',
          'server/features.ts',
          'server/start.ts',
          'server/platform/errors.ts',
          'server/platform/orm-options.ts',
          'server/platform/sqlite-driver.ts',
        ].includes(file)),
  )
  expect(entries).toEqual(
    expect.arrayContaining(['standalone/app.ts', 'server/features.ts', 'server/diary/diary.routes.ts', 'server/start.ts', 'server/platform/orm-options.ts']),
  )
  const reached = reachedWithoutNode(entries)
  const found: string[] = []
  for (const file of reached.keys()) {
    for (const { from, to, runtime } of imports) {
      if (from !== file || !runtime) continue
      if (!files.includes(to) && !to.endsWith('.json') && !/^(@mikro-orm\/|kysely$|@sqlite\.org\/sqlite-wasm$)/.test(to))
        found.push(`${file} → ${to} (imported by ${reached.get(file)})`)
    }
    const code = readFileSync(path.join(root, file), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '')
    if (/\bBuffer\.|\b__dirname\b|import\.meta\.(dirname|filename)/.test(code)) found.push(`${file} uses a global of Node's`)
  }
  expect(found).toEqual([])
})

test('only entities.ts files and platform/ define tables', () => {
  const found = files.filter(
    (file) =>
      file.startsWith('server/') &&
      !isTestCode(file) &&
      !file.endsWith('/entities.ts') &&
      !file.startsWith('server/platform/') &&
      readFileSync(path.join(root, file), 'utf8').includes('defineEntity('),
  )
  expect(found).toEqual([])
})
