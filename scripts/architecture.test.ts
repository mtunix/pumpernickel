// The import structure of the code (docs/reference.md, "Code"): read from the source files themselves, the way
// server/platform/raw-sql.test.ts reads them for SQL. Each check has a list of known exceptions, each with its
// reason; an exception that no longer happens fails too, so the lists only shrink. The check of shared/ has none: it
// starts pure and stays so. Test files and test helpers are exempt from every check but the cycles: they may reach
// anywhere to set up what they test.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const root = path.join(import.meta.dirname, '..')
const sourceFolders = ['server', 'shared', 'client', 'scripts']

/** Import cycles allowed for now: each the exact set of files that import each other, with why it is still there. */
const knownCycles: { files: string[]; reason: string }[] = [
  {
    files: [
      'server/diary/combos.ts',
      'server/diary/diary.ts',
      'server/diary/foods.ts',
      'server/diary/items.ts',
      'server/diary/recipe-nutrients.ts',
      'server/diary/recipes.ts',
    ],
    reason: "the diary's entities live in the files that use them (restructure plan, phase 3)",
  },
  {
    files: [
      'server/creatine.ts',
      'server/supplements.ts',
      'server/training/log.ts',
      'server/training/plan.ts',
      'server/training/records.ts',
      'server/training/setting.ts',
      'server/weight.ts',
    ],
    reason: "training's entities live in the files that use them, and supplements ask training for its dates (phase 3)",
  },
  { files: ['server/platform/legacy-schema.ts', 'server/platform/orm.ts'], reason: 'opening a database adopts a legacy file, which needs the ORM (phase 2)' },
]

/** Server modules the client still imports directly (each should be in shared/), with why. */
const knownClientImports: { target: string; reason: string }[] = []

/** Imports from platform/ of code above it, each with the commit of phase 2 that removes it. */
const entityList = 'the list of entities, which goes to server/entities.ts (phase 2, commit 2)'
const knownPlatformImports: { from: string; to: string; reason: string }[] = [
  { from: 'server/platform/orm.ts', to: 'server/activities/activities.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/auth/tables.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/body.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/diary/combos.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/diary/diary.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/diary/foods.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/diary/meals.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/diary/recipes.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/import-ont/import.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/reminders.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/settings.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/supplements.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/training/log.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/training/plan.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/training/records.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/training/setting.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/waist.ts', reason: entityList },
  { from: 'server/platform/orm.ts', to: 'server/weight.ts', reason: entityList },
  { from: 'server/platform/request-em.ts', to: 'server/auth/sessions.ts', reason: 'the sign-in guards, which go to auth/guards.ts (phase 2, commit 4)' },
  { from: 'server/platform/users.ts', to: 'server/auth/passwords.ts', reason: 'the username rules, which come to users.ts (phase 2, commit 5)' },
]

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
