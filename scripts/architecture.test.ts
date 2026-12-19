// The import structure of the code (docs/reference.md, "Code"): read from the source files themselves, the way
// server/platform/raw-sql.test.ts reads them for SQL. Each check has a list of known exceptions, each with its reason;
// an exception that no longer happens fails too, so the lists only shrink. The check of shared/ has none: it starts
// pure and stays so; nor has the check that a feature reaches another only through its index.ts, which holds since the
// restructure's phase 5. Test files and test helpers are exempt from every check but the cycles: they may reach
// anywhere to set up what they test.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const root = path.join(import.meta.dirname, '..')
const sourceFolders = ['server', 'shared', 'client', 'scripts']

/** Import cycles allowed for now: each the exact set of files that import each other, with why it is still there. */
const knownCycles: { files: string[]; reason: string }[] = []

/** Server modules the client still imports directly (each should be in shared/), with why. */
const knownClientImports: { target: string; reason: string }[] = []

/** Imports from platform/ of the features above it, each with why it is still there. */
const knownPlatformImports: { from: string; to: string; reason: string }[] = []

/**
 * The server's features, in their order (docs/reference.md, "Code", names it): each builds on those to its left and
 * never imports one to its right.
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

/** Imports of a feature against the order (or of a server file outside the features), each with why it is still there. */
const knownFeatureImports: { from: string; to: string; reason: string }[] = []

/** Server files that import express but are no routes file, platform/ or composition, each with why it is still there. */
const knownExpressImports: { file: string; reason: string }[] = []

/** Server files that define a table (defineEntity) but are no entities.ts or platform/, each with why it is still there. */
const knownEntityDefinitions: { file: string; reason: string }[] = []

/** The composition files: they put the features together, so they may import every feature, and express. */
const compositionFiles = ['server/main.ts', 'server/app.ts', 'server/cli.ts', 'server/db.ts', 'server/entities.ts']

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

/** A test file or a helper only tests use: exempt from everything but the cycles. */
const isTestCode = (file: string) =>
  /\.test\.tsx?$/.test(file) || /(^|\/)(test-[\w-]+|fake-[\w-]+|fixture-zip)\.tsx?$/.test(file) || /(^|\/)testing\//.test(file)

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
  expect(imports).toContainEqual({ from: 'server/main.ts', to: 'server/app.ts', runtime: true })
  expect(imports).toContainEqual({ from: 'server/app.ts', to: 'express', runtime: true })
  expect(imports.some(({ runtime }) => !runtime)).toBe(true)
})

test('no module imports itself back, through any chain of imports', () => {
  const cycles = importCycles().map((files) => files.join(' → '))
  const known = knownCycles.map(({ files }) => [...files].sort().join(' → '))
  expect({ new: cycles.filter((cycle) => !known.includes(cycle)), gone: known.filter((cycle) => !cycles.includes(cycle)) }).toEqual({ new: [], gone: [] })
})

test('the client imports server code only from shared/', () => {
  const targets = [
    ...new Set(imports.filter(({ from, to }) => from.startsWith('client/') && !isTestCode(from) && to.startsWith('server/')).map(({ to }) => to)),
  ].sort()
  const known = knownClientImports.map(({ target }) => target)
  expect({ new: targets.filter((target) => !known.includes(target)), gone: known.filter((target) => !targets.includes(target)) }).toEqual({
    new: [],
    gone: [],
  })
})

test('shared/ imports only shared/: no server or client code, no package, no builtin', () => {
  const outside = imports.filter(({ from, to }) => from.startsWith('shared/') && !isTestCode(from) && !to.startsWith('shared/'))
  expect(outside.map(({ from, to }) => `${from} → ${to}`)).toEqual([])
})

test('platform/ imports only platform/, shared/ and packages', () => {
  // Type imports count too: this is about what platform/ knows, not only what it runs. The one lasting exception is
  // the list of entities: the ORM needs every feature's tables, and server/entities.ts is where they are put together.
  const isAllowed = (from: string, to: string) =>
    !/^(server|client|shared)\//.test(to) || // a package, a builtin, or a file outside the code (package.json)
    to.startsWith('server/platform/') ||
    to.startsWith('shared/') ||
    (from === 'server/platform/orm.ts' && to === 'server/entities.ts')
  const outside = imports
    .filter(({ from, to }) => from.startsWith('server/platform/') && !isTestCode(from) && !isAllowed(from, to))
    .map(({ from, to }) => `${from} → ${to}`)
  const known = knownPlatformImports.map(({ from, to }) => `${from} → ${to}`)
  expect({ new: [...new Set(outside)].filter((edge) => !known.includes(edge)), gone: known.filter((edge) => !outside.includes(edge)) }).toEqual({
    new: [],
    gone: [],
  })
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
  const known = knownFeatureImports.map(({ from, to }) => `${from} → ${to}`)
  expect({ new: [...new Set(outside)].filter((edge) => !known.includes(edge)), gone: known.filter((edge) => !outside.includes(edge)) }).toEqual({
    new: [],
    gone: [],
  })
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
  const known = knownExpressImports.map(({ file }) => file)
  expect({ new: found.filter((file) => !known.includes(file)), gone: known.filter((file) => !found.includes(file)) }).toEqual({ new: [], gone: [] })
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
  const known = knownEntityDefinitions.map(({ file }) => file)
  expect({ new: found.filter((file) => !known.includes(file)), gone: known.filter((file) => !found.includes(file)) }).toEqual({ new: [], gone: [] })
})
