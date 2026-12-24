// npm run red-check: proves that the new and changed tests fail on the code of before the change, as CLAUDE.md's
// first rule asks. Usage: node scripts/red-check.ts [--base <ref> | --base-exact <ref>] [--allow-green <name>]… [files…]
// (docs/reference/develop.md, "Develop", says what it does and how it counts.)
//
// The base's code in a temporary git worktree, with today's test files and test helpers copied in and this checkout's
// node_modules linked; vitest run there by the base's own config, so its global setup takes the test lock as every
// run does (a real vitest can't run in this file's tests: it would wait for the lock their run holds), with the
// reporter of scripts/red-check-reporter.ts. Then each test of its report is judged (judge), and only the new and
// changed ones count (testShape, changesIn and isChanged say which). The worktree goes in every case, also when the run
// is stopped; one left by a run that was killed goes at the next run's start.
import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import ts from 'typescript'
import { isTestCode } from './is-test-code.ts'
import type { RedCheckReport } from './red-check-reporter.ts'

export type { RedCheckReport }

/** Where vitest says a test is (its test() call, with --includeTaskLocation): 1-based. */
export type Location = { line: number; column: number }

/** Lines of a file, from and to inclusive; a deletion is the point between two lines (from = to = n + 0.5). */
export type Lines = { from: number; to: number }

/**
 * - red, red-import, red-helper: it failed on the old code (red-import: for a module or export that isn't there;
 *   red-helper: in a test helper copied in as it is now);
 * - timeout: it (or its hook) timed out there, which says nothing either way;
 * - green: it passed there;
 * - skipped: the source skips it (skip, todo);
 * - unexplained: it was skipped there, or never finished, for no reason the report gives.
 */
export type Verdict = 'red' | 'red-import' | 'red-helper' | 'timeout' | 'green' | 'skipped' | 'unexplained'

/** A test on the old code. `name` is its describes' and its title joined by ' > ', as --allow-green takes it. */
export type Judgement = { file: string; name: string; verdict: Verdict; changed: boolean; why?: string; line?: number }

/** Which of the tests vitest reported at one location this is (a table's rows share their test's location). */
export type Nth = { index: number; of: number }

/** What vitest (and React) say when a module, or an export of one, isn't there: the old code lacks what a test uses. */
const missing = [
  /Cannot find (module|package) '/,
  /Failed to (load url|resolve import) /,
  /does not provide an export named /,
  /__vite_ssr_import_\d+__\.[\w$]+\)? is not a (function|constructor)/,
  /Element type is invalid: expected a string .* but got: undefined/,
]
const timedOut = /\b(Test|Hook) timed out in \d+ms/

/** An error's message: its lines before the stack's first frame, joined (a pretty-printed body spans several). */
const messageOf = (text: string) => {
  const lines = text.split('\n')
  const stack = lines.findIndex((line) => /^\s+at /.test(line))
  return (stack === -1 ? lines : lines.slice(0, stack))
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ')
}

/** The files of the stack's frames (`at f (/path:1:2)`, `at /path:1:2`, file:// URLs too), in order. */
const framesOf = (text: string) =>
  [...text.matchAll(/^\s+at (?:.*?\()?(?:file:\/\/)?(\/[^\s()]+?):(\d+):\d+\)?$/gm)].map(([, path, line]) => ({ path, line: Number(line) }))

/**
 * Each test of the report on the old code, its file relative to dir (the worktree it ran in). changed(file, location,
 * nth) says whether the test is new or changed; with no location, whether the file is. helpers are the test helpers
 * copied in (from the repository's root): a failure whose first frame in the repository is in one is red-helper.
 */
export function judge(
  report: RedCheckReport,
  dir: string,
  { changed, helpers = new Set() }: { changed: (file: string, location?: Location, nth?: Nth) => boolean; helpers?: ReadonlySet<string> },
): Judgement[] {
  const fromDir = (path: string) => relative(dir, path).split(sep).join('/')
  return report.testResults.flatMap(({ name: path, message, assertionResults }) => {
    const file = fromDir(path)
    const failure = (text: string): Pick<Judgement, 'verdict' | 'why' | 'line'> => {
      const why = messageOf(text).replaceAll(`${dir}/`, '')
      const frames = framesOf(text)
      const line = frames.find((frame) => frame.path === path)?.line
      const first = frames.find((frame) => frame.path.startsWith(`${dir}/`) && !frame.path.includes('/node_modules/'))
      const verdict: Verdict = timedOut.test(why)
        ? 'timeout'
        : missing.some((pattern) => pattern.test(why))
          ? 'red-import'
          : first && helpers.has(fromDir(first.path))
            ? 'red-helper'
            : 'red'
      return { verdict, why, ...(line ? { line } : {}) }
    }
    if (assertionResults.length === 0) return message ? [{ file, name: '(the whole file)', changed: changed(file), ...failure(message) }] : []
    const at = (location?: Location) => (location ? `${location.line}:${location.column}` : '')
    const of = new Map<string, number>()
    for (const test of assertionResults) of.set(at(test.location), (of.get(at(test.location)) ?? 0) + 1)
    const seen = new Map<string, number>()
    let timedOutFirst: string | undefined // the first test of the file that timed out
    return assertionResults.map((test): Judgement => {
      const judgement = judgeOne(test)
      if (judgement.verdict === 'timeout') timedOutFirst ??= judgement.name
      else if (timedOutFirst && judgement.verdict.startsWith('red'))
        // Its work may still run (a PGlite test goes on writing) and spoil this one: red or not, it can't be told.
        return { ...judgement, verdict: 'timeout', why: `after "${timedOutFirst}" timed out in this file (its work may still run): ${judgement.why}` }
      return judgement
    })
    function judgeOne(test: (typeof assertionResults)[number]): Judgement {
      const index = seen.get(at(test.location)) ?? 0
      seen.set(at(test.location), index + 1)
      const nth = { index, of: of.get(at(test.location))! }
      const base = { file, name: [...test.ancestorTitles, test.title].join(' > '), changed: changed(file, test.location, nth) }
      if (test.status === 'passed') return { ...base, verdict: 'green' }
      if (test.status === 'failed') return { ...base, ...failure(test.failureMessages[0] ?? '') }
      if (test.mode === 'skip' || test.mode === 'todo') return { ...base, verdict: 'skipped' }
      // Skipped (or never finished) though the source runs it: a hook around it failed, or the test skipped itself.
      if (test.hookError) return { ...base, ...failure(test.hookError) }
      if (message) return { ...base, ...failure(message) }
      // Skipped with no hook or file error: by the test itself (ctx.skip()). Never finished: no reason is known.
      return { ...base, verdict: test.status === 'skipped' ? 'skipped' : 'unexplained' }
    }
  })
}

/** The lines of the file now that `git diff -U0` of one file added or changed, and the points it deleted lines at. */
export function changesIn(diff: string): Lines[] {
  return [...diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)].map(([, start, count = '1']) =>
    count === '0' ? { from: Number(start) + 0.5, to: Number(start) + 0.5 } : { from: Number(start), to: Number(start) + Number(count) - 1 },
  )
}

/** Whether any of the lines meets any of the changes. */
export const touches = (lines: Lines[], changes: Lines[]) => lines.some((line) => changes.some((change) => line.from <= change.to && change.from <= line.to))

/**
 * A test as the source has it: `common`, the lines whose change changes every test vitest reports at its location (the
 * call; for a table's test its name, function and callee); `tables`, the tables it is a row of (its own test.each or
 * test.for, the describe.each and describe.for around it), outermost first, each with its rows' lines when the rows
 * are an array literal (written there, or in a declaration it names, in the file or a describe), else `lines` (its
 * argument and the declarations it names); `covers`, every line that belongs to the test.
 */
export type TestShape = { common: Lines[]; tables: { at: number; rows?: Lines[]; lines: Lines[] }[]; covers: Lines[] }

/** The shape of the test vitest locates in this source (testShape(source, file)(location)); undefined where there is no call. */
export function testShape(source: string, fileName: string): (location: Location) => TestShape | undefined {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const lineOf = (position: number) => file.getLineAndCharacterOfPosition(position).line + 1
  const linesOf = (node: ts.Node): Lines => ({ from: lineOf(node.getStart(file)), to: lineOf(node.getEnd()) })

  /** The statement that declares name in the scope of node or one around it (a describe's function, the file). */
  const declarationOf = (name: string, node: ts.Node) => {
    for (let scope: ts.Node | undefined = node; scope; scope = scope.parent) {
      if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue
      for (const statement of scope.statements) {
        if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return { statement }
        if (ts.isVariableStatement(statement))
          for (const declaration of statement.declarationList.declarations)
            if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return { statement, initializer: declaration.initializer }
      }
    }
    return undefined
  }
  const named = (node: ts.Node): string[] => [...(ts.isIdentifier(node) ? [node.text] : []), ...node.getChildren(file).flatMap(named)]
  /** The rows of an array literal, or of the one a name is declared as; undefined for anything else (a spread, a call). */
  const rowsOf = (expression: ts.Expression, depth = 0): readonly ts.Expression[] | undefined => {
    let inner = expression
    while (ts.isParenthesizedExpression(inner) || ts.isAsExpression(inner) || ts.isSatisfiesExpression(inner)) inner = inner.expression
    if (ts.isArrayLiteralExpression(inner)) return inner.elements.some(ts.isSpreadElement) ? undefined : inner.elements
    if (!ts.isIdentifier(inner) || depth > 3) return undefined
    const initializer = declarationOf(inner.text, inner)?.initializer
    return initializer ? rowsOf(initializer, depth + 1) : undefined
  }
  /** The table of `test.each(rows)(…)`, `describe.for(rows)(…)` or test.each`…`(…): its argument (or template). */
  const tableOf = (call: ts.CallExpression) => {
    const callee = call.expression
    const isTable = (expression: ts.Expression) => ts.isPropertyAccessExpression(expression) && /^(each|for)$/.test(expression.name.text)
    if (ts.isCallExpression(callee) && isTable(callee.expression))
      return { callee: callee.expression, argument: callee.arguments[0] as ts.Expression | undefined }
    if (ts.isTaggedTemplateExpression(callee) && isTable(callee.tag)) return { callee: callee.tag, template: callee.template }
    return undefined
  }

  return ({ line, column }) => {
    const starts = file.getLineStarts()
    if (line < 1 || line > starts.length || column < 1) return undefined
    const position = starts[line - 1] + column - 1
    if (position >= (starts[line] ?? file.getEnd() + 1)) return undefined // past the end of its line
    let found: ts.CallExpression | undefined
    const visit = (node: ts.Node) => {
      if (node.getStart(file) > position || position >= node.getEnd()) return
      if (ts.isCallExpression(node)) found = node
      ts.forEachChild(node, visit)
    }
    ts.forEachChild(file, visit)
    if (!found) return undefined
    // Vitest may point into the callee of a table's test (`test.each(rows)`): the test is the call of what it returns.
    while (ts.isCallExpression(found.parent) && found.parent.expression === found) found = found.parent

    const own = tableOf(found)
    const common = own ? [linesOf(own.callee), ...found.arguments.map(linesOf)] : [linesOf(found)]
    const tables: TestShape['tables'] = []
    const covers = [linesOf(found)]
    for (let node: ts.Node = found; node !== file; node = node.parent) {
      const table = ts.isCallExpression(node) ? tableOf(node) : undefined
      if (!table) continue
      const argument = 'template' in table ? table.template : table.argument
      if (!argument) continue
      const declarations = new Set<ts.Node>()
      for (const name of named(argument)) {
        const declaration = declarationOf(name, node)
        if (declaration) declarations.add(declaration.statement)
      }
      const lines = [linesOf(argument), ...[...declarations].map(linesOf)]
      const rows = 'template' in table ? undefined : rowsOf(table.argument!)
      tables.unshift({ at: lineOf(node.getStart(file)), lines, ...(rows ? { rows: rows.map(linesOf) } : {}) })
      covers.push(...lines)
    }
    return { common, tables, covers }
  }
}

/**
 * Whether the nth test vitest reported at a shape's location is new or changed: its common lines, or its row of each
 * table. The rows of a table without an array literal can't be told apart: when such a table is touched, every test
 * it makes counts (`unmapped`); nor can rows written on one line, when it changed (each of them counts, `unmapped`). Rows are counted out from the last table (the n-th test of `test.each` inside a
 * `describe.each` of 2 rows by 3: describe row ⌊n / 3⌋, test row n mod 3); one table's count may be unknown, as
 * the number of tests tells it.
 */
export function isChanged({ common, tables }: TestShape, changes: Lines[], { index, of }: Nth): { changed: boolean; unmapped: boolean } {
  const unknown = tables.filter((table) => !table.rows)
  let unmapped = unknown.some((table) => touches(table.lines, changes))
  const known = tables.reduce((product, table) => product * (table.rows?.length ?? 1), 1)
  if (touches(common, changes)) return { changed: true, unmapped: false }
  if (unknown.length > 1 || known === 0 || of % known !== 0 || (unknown.length === 0 && of !== known)) {
    // The tests don't add up to the rows (a table whose count can't be told): every one counts if a table is touched.
    const changed = tables.some((table) => touches([...table.lines, ...(table.rows ?? [])], changes))
    return { changed, unmapped: changed }
  }
  let rest = index
  let changed = false
  for (const table of tables.toReversed()) {
    const count = table.rows?.length ?? of / known
    const row = rest % count
    rest = Math.floor(rest / count)
    if (table.rows ? touches([table.rows[row]], changes) : touches(table.lines, changes)) changed = true
    if (table.rows && sharesChangedLine(table.rows, row, changes)) unmapped = true
  }
  return { changed, unmapped }
}

/** Whether a row of a table shares a changed line with another row (rows written on one line): they can't be told apart. */
export const sharesChangedLine = (rows: Lines[], row: number, changes: Lines[]) =>
  rows.some(
    (other, at) =>
      at !== row &&
      touches(
        [{ from: Math.max(other.from, rows[row].from), to: Math.min(other.to, rows[row].to) }].filter(({ from, to }) => from <= to),
        changes,
      ),
  )

/** How many lines of the text the changes add or change that are in none of the covers (deletions, blank lines and comments aside). */
export function linesOutside(changes: Lines[], covers: Lines[], text: string[]) {
  let count = 0
  for (const { from, to } of changes) {
    if (!Number.isInteger(from)) continue
    for (let line = from; line <= Math.min(to, text.length); line++) {
      if (/^\s*(\/\/.*)?$/.test(text[line - 1])) continue
      if (!covers.some((cover) => cover.from <= line && line <= cover.to)) count++
    }
  }
  return count
}

const plural = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`
/** A word for a POSIX shell, in single quotes. */
const quoted = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`
const shown = (text: string) => (text.length > 200 ? `${text.slice(0, 199)}…` : text)
const verdicts = ['red', 'red-import', 'red-helper', 'timeout', 'green', 'skipped', 'unexplained'] as const

/**
 * What to print, by file in the order given, with the notes on each file, and the exit code: 1 if a new or changed
 * test is green and not allowed; else 2 if one could not be judged (it timed out, or was skipped for no reason known,
 * or its file was not taken by the old config); else 0.
 */
export function summarize(
  judgements: Judgement[],
  { files, allowGreen, notes = new Map() }: { files: string[]; allowGreen: string[]; notes?: ReadonlyMap<string, string[]> },
): { code: number; lines: string[] } {
  const allowed = new Set(allowGreen)
  const lines: string[] = []
  const notTaken = files.filter((file) => !judgements.some((judgement) => judgement.file === file))
  for (const file of files) {
    lines.push(file)
    const ofFile = judgements.filter((judgement) => judgement.file === file)
    if (ofFile.length === 0) lines.push("  not taken by the old config: vitest ran nothing of it there, so its tests can't be judged")
    for (const { name, verdict, why, line } of ofFile.filter((judgement) => judgement.changed)) {
      lines.push(`  ${verdict.padEnd(12)}${name}${verdict === 'green' && allowed.has(name) ? ' (allowed)' : ''}`)
      if (why) lines.push(`                ${shown(why)}${line ? ` (line ${line})` : ''}`)
    }
    const unchanged = ofFile.filter((judgement) => !judgement.changed)
    if (unchanged.length > 0) {
      const counts = verdicts
        .map((verdict) => [verdict, unchanged.filter((judgement) => judgement.verdict === verdict).length] as const)
        .filter(([, count]) => count > 0)
        .map(([verdict, count]) => `${count} ${verdict}`)
      lines.push(`  ${plural(unchanged.length, 'unchanged test')}, not judged: ${counts.join(', ')}`)
    }
    for (const note of notes.get(file) ?? []) lines.push(`  ${note}`)
    lines.push('')
  }
  const judged = judgements.filter((judgement) => judgement.changed)
  const count = (verdict: Verdict) => judged.filter((judgement) => judgement.verdict === verdict).length
  const counts = verdicts.filter((verdict) => count(verdict) > 0).map((verdict) => `${count(verdict)} ${verdict}`)
  lines.push(`${plural(judged.length, 'new or changed test')}${counts.length > 0 ? `: ${counts.join(', ')}` : ''}.`)
  const greens = judged.filter((judgement) => judgement.verdict === 'green')
  for (const name of allowed) if (!greens.some((judgement) => judgement.name === name)) lines.push(`--allow-green ${quoted(name)} names no green test.`)
  if (count('red-import') > 0) lines.push('Check by hand that each red-import fails for the reason the change gives (a module or export it adds).')
  if (count('red-helper') > 0)
    lines.push('Check by hand that each red-helper fails for the change, not for a test helper changed with it (its first frame is in one).')
  const failing = greens.filter((judgement) => !allowed.has(judgement.name))
  if (failing.length > 0) {
    lines.push(
      `FAIL: ${plural(failing.length, 'test passes', 'tests pass')} on the old code, so ${failing.length === 1 ? 'it proves' : 'they prove'} nothing about the change. Make ${failing.length === 1 ? 'it' : 'each'} fail without the change;`,
      'if a test only pins what the old code did already (a refactor), allow it:',
      ...[...new Set(failing.map((judgement) => judgement.name))].map((name) => `  --allow-green ${quoted(name)}`),
    )
  }
  const unjudged = [
    ...(count('timeout') > 0
      ? [`${plural(count('timeout'), 'test')} timed out on the old code (under load?), which says nothing either way: run the check again.`]
      : []),
    ...(count('unexplained') > 0 ? [`${plural(count('unexplained'), 'test was', 'tests were')} skipped on the old code for no reason the report gives.`] : []),
    ...(notTaken.length > 0 ? [`${plural(notTaken.length, 'test file was', 'test files were')} not taken by the old config.`] : []),
  ]
  if (unjudged.length > 0) lines.push(...unjudged.map((line) => `COULD NOT JUDGE: ${line}`))
  if (failing.length > 0) return { code: 1, lines }
  if (unjudged.length > 0) return { code: 2, lines }
  const allowedCount = greens.length
  if (judged.length === 0) lines.push('No test was added or changed in these files (a change outside every test counts for none): nothing to judge.')
  else lines.push(`OK: no new or changed test passes on the old code${allowedCount > 0 ? `, but the ${allowedCount} allowed` : ''}.`)
  return { code: 0, lines }
}

const usage = `Usage: node scripts/red-check.ts [--base <ref> | --base-exact <ref>] [--allow-green <name>]… [test files…]

Runs the new and changed tests on the code of before the change and fails if one passes there.
  --base <ref>           the code of before: where HEAD left <ref> (their merge-base), e.g. --base dev for a branch
                         (default: HEAD while the working tree has test or tracked changes not committed, else HEAD~1)
  --base-exact <ref>     the commit <ref> itself, wherever it is
  --allow-green <name>   a test allowed to pass on the old code (one that pins a refactor), by the name the check prints
  test files…            these instead of the test files added or changed since the base`

type Arguments = { base?: string; exact: boolean; allowGreen: string[]; files: string[]; help: boolean }

/** The command line; an error names what was wrong. */
export function parseArguments(argv: string[]): Arguments | { error: string } {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        base: { type: 'string' },
        'base-exact': { type: 'string' },
        'allow-green': { type: 'string', multiple: true },
        help: { type: 'boolean', short: 'h' },
      },
    })
    if (values.base !== undefined && values['base-exact'] !== undefined) return { error: 'give --base or --base-exact, not both' }
    return {
      base: values.base ?? values['base-exact'],
      exact: values['base-exact'] !== undefined,
      allowGreen: values['allow-green'] ?? [],
      files: positionals,
      help: values.help ?? false,
    }
  } catch (error) {
    return { error: (error as Error).message }
  }
}

/** A reason the check cannot run (exit 2). */
class Refusal extends Error {}

/** A test file vitest runs (e2e/ is Playwright's). */
const isVitestFile = (file: string) => /\.test\.tsx?$/.test(file) && !file.startsWith('e2e/')
/** A file the tests may need besides the test files: a helper only tests use, or test data. */
const isTestHelper = (file: string) => !isVitestFile(file) && !file.startsWith('e2e/') && (isTestCode(file) || /(^|\/)fixtures\//.test(file))

/** The temporary worktrees' folder names, and the reason each is locked with: the run's pid. */
const prefix = 'pumpernickel-red-check-'
const lockReason = (pid: number) => {
  const start = startOf(pid)
  return `red-check pid ${pid}${start ? ` start ${start}` : ''}`
}

export type RedCheckIo = {
  /** Where it is run (default: the process's directory); the repository is the one around it. */
  cwd?: string
  say?: (line: string) => void
  /** Runs vitest in dir on the files (from the repository's root), with the reporter writing to reportFile. */
  runVitest?: (dir: string, files: string[], reportFile: string) => Promise<void>
  /** Stops the check (a signal to the process): the run is ended, the worktree removed, and the answer is 130. */
  signal?: AbortSignal
}

/** The check, with what it prints said line by line; its exit code. */
export async function redCheck(
  argv: string[],
  { cwd = process.cwd(), say = (line) => console.log(line), runVitest, signal }: RedCheckIo = {},
): Promise<number> {
  const args = parseArguments(argv)
  if ('error' in args) {
    say(`red-check: ${args.error}\n\n${usage}`)
    return 2
  }
  if (args.help) {
    say(usage)
    return 0
  }
  try {
    return await check(args, cwd, say, runVitest ?? ((dir, files, reportFile) => vitest(dir, files, reportFile, signal)), signal)
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    say(`red-check: ${error.message}`)
    return signal?.aborted ? 130 : 2
  }
}

async function check(
  { base: asked, exact, allowGreen, files: given }: Arguments,
  cwd: string,
  say: (line: string) => void,
  runVitest: NonNullable<RedCheckIo['runVitest']>,
  signal: AbortSignal | undefined,
) {
  const git = (args: string[], options: { root?: string } = {}) => {
    try {
      return execFileSync('git', args, { cwd: options.root ?? cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 })
    } catch (error) {
      throw new Refusal(`git ${args.join(' ')} failed: ${String((error as { stderr?: string }).stderr ?? error).trim()}`)
    }
  }
  const root = git(['rev-parse', '--show-toplevel']).trim()
  const inRoot = (args: string[]) => git(args, { root })
  removeLeftWorktrees(root, inRoot, say)

  const files = given.map((file) => {
    const path = relative(root, resolve(cwd, file))
    if (path === '' || path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path)) throw new Refusal(`${file} is outside the repository.`)
    return path.split(sep).join('/')
  })
  for (const file of files) {
    if (!isVitestFile(file)) throw new Refusal(`${file} is no vitest test file (*.test.ts or *.test.tsx, not in e2e/).`)
    if (!existsSync(join(root, file))) throw new Refusal(`${file} is not there.`)
  }

  const split = (text: string) => text.split('\0').filter(Boolean)
  const untracked = split(inRoot(['ls-files', '--others', '--exclude-standard', '-z']))
  // Not committed: tracked changes, or new test files and helpers (a stray notes file is no change to check).
  const committed =
    inRoot(['status', '--porcelain', '--untracked-files=no']).trim() === '' && !untracked.some((file) => isVitestFile(file) || isTestHelper(file))
  const base = asked ?? (committed ? 'HEAD~1' : 'HEAD')
  const commitOf = (ref: string) => {
    try {
      return execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim()
    } catch {
      throw new Refusal(asked ? `${ref} is no commit.` : `${ref} is no commit (a repository of one commit?): name one with --base.`)
    }
  }
  let commit = commitOf(base)
  let label = base
  if (asked && !exact) {
    try {
      commit = execFileSync('git', ['merge-base', 'HEAD', commit], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    } catch {
      throw new Refusal(`HEAD and ${base} have no commit in common: name the commit with --base-exact.`)
    }
    label = `the merge-base of HEAD and ${base}`
  }
  const why = !asked
    ? committed
      ? ', as the working tree is committed'
      : ', as the working tree has changes not committed'
    : exact
      ? ', exactly as given'
      : ''
  const subject = inRoot(['log', '-1', '--format=%h %s', commit]).trim()
  const short = subject.split(' ', 1)[0]
  say(`red-check: base ${label} (${subject})${why}.`)

  // Changed since the base: renamed files under their new name, from the old one; untracked files too.
  const renamedFrom = new Map<string, string>()
  const tracked: string[] = []
  const status = split(inRoot(['diff', '-M', '--name-status', '-z', commit, '--']))
  for (let at = 0; at < status.length;) {
    const kind = status[at]
    if (/^[RC]/.test(kind)) {
      if (kind.startsWith('R')) renamedFrom.set(status[at + 2], status[at + 1])
      tracked.push(status[at + 2])
      at += 3
    } else {
      if (kind !== 'D') tracked.push(status[at + 1])
      at += 2
    }
  }
  const changed = [...new Set([...tracked, ...untracked])].sort()
  const testFiles = files.length > 0 ? files : changed.filter(isVitestFile)
  if (testFiles.length === 0) {
    say(`No test file was added or changed since ${short}: nothing to check.`)
    return 0
  }
  const helpers = changed.filter(isTestHelper)

  if (!inRoot(['show', `${commit}:vite.config.ts`]).includes('scripts/test-lock.ts'))
    throw new Refusal(`the vite.config.ts of ${short} takes no test lock (scripts/test-lock.ts, since 48bb222): pick a later base.`)
  const modules = join(root, 'node_modules')
  if (!existsSync(join(modules, 'vitest', 'vitest.mjs'))) throw new Refusal(`no vitest in ${modules}: npm ci first.`)

  // What changed in each test file: from the diff to the base (to its old name, if renamed), or all of it when new.
  const inBase = (file: string) => {
    try {
      execFileSync('git', ['cat-file', '-e', `${commit}:${file}`], { cwd: root, stdio: 'ignore' })
      return true
    } catch {
      return false
    }
  }
  const changes = new Map<string, Lines[]>()
  for (const file of testFiles) {
    const old = renamedFrom.get(file) ?? file
    changes.set(
      file,
      inBase(old)
        ? changesIn(inRoot(['diff', '-U0', '-M', '--no-ext-diff', '--no-color', commit, '--', ...new Set([old, file])]))
        : [{ from: 0, to: Infinity }],
    )
  }
  const sources = new Map(testFiles.map((file) => [file, readFileSync(join(root, file), 'utf8')]))
  const shapeOf = new Map(testFiles.map((file) => [file, testShape(sources.get(file)!, file)]))

  say(`Test files: ${testFiles.map((file) => (renamedFrom.has(file) ? `${file} (was ${renamedFrom.get(file)})` : file)).join(', ')}`)
  say(`Test helpers, as they are now: ${helpers.length > 0 ? helpers.join(', ') : 'none changed'}`)

  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)))
  try {
    inRoot(['worktree', 'add', '--detach', '--quiet', '--lock', '--reason', lockReason(process.pid), dir, commit])
    symlinkSync(realpathSync(modules), join(dir, 'node_modules'))
    for (const file of [...testFiles, ...helpers]) {
      mkdirSync(dirname(join(dir, file)), { recursive: true })
      copyFileSync(join(root, file), join(dir, file))
    }
    copyFileSync(join(import.meta.dirname, 'red-check-reporter.ts'), join(dir, '.red-check-reporter.ts'))
    if (signal?.aborted) throw new Refusal('stopped.')
    say(`Running them on the code of ${short}, in ${dir} (vitest takes its turn: scripts/test-lock.ts)…`)
    const reportFile = join(dir, '.red-check-report.json')
    await runVitest(dir, testFiles, reportFile)
    if (signal?.aborted) throw new Refusal('stopped.')
    if (!existsSync(reportFile)) throw new Refusal('vitest wrote no report (its output above says why).')
    let report: RedCheckReport
    try {
      report = JSON.parse(readFileSync(reportFile, 'utf8')) as RedCheckReport
    } catch (error) {
      throw new Refusal(`vitest's report ${reportFile} is not whole (${(error as Error).message}): is the disk full? (df -h ${tmpdir()})`)
    }
    const ran = { testResults: report.testResults.filter(({ name }) => testFiles.includes(relative(dir, name).split(sep).join('/'))) }

    const notes = new Map<string, string[]>()
    const note = (file: string, text: string) => notes.set(file, [...new Set([...(notes.get(file) ?? []), text])])
    const covers = new Map<string, Lines[]>()
    const judgements = judge(ran, dir, {
      helpers: new Set(helpers),
      changed: (file, location, nth) => {
        const fileChanges = changes.get(file) ?? []
        const shape = location && shapeOf.get(file)?.(location)
        if (!shape || !nth) return touches([{ from: 0, to: Infinity }], fileChanges)
        covers.set(file, [...(covers.get(file) ?? []), ...shape.covers])
        const { changed, unmapped } = isChanged(shape, fileChanges, nth)
        const unknown = shape.tables.find((table) => !table.rows && touches(table.lines, fileChanges))
        const oneLine = shape.tables.find((table) => table.rows?.some((_, row) => sharesChangedLine(table.rows!, row, fileChanges)))
        if (unmapped && unknown) note(file, `the rows of the table at line ${unknown.at} can't be told apart (no array literal): all its tests are judged`)
        else if (unmapped)
          note(file, `the rows of the table at line ${oneLine?.at ?? location.line} share a changed line, so they can't be told apart: all of them are judged`)
        return changed
      },
    })
    // A file vitest located no test in (it failed as a whole) has no lines to tell apart.
    for (const file of testFiles.filter((file) => covers.has(file) && inBase(renamedFrom.get(file) ?? file))) {
      const outside = linesOutside(changes.get(file) ?? [], covers.get(file)!, sources.get(file)!.split('\n'))
      if (outside > 0)
        note(
          file,
          `${plural(outside, 'changed line')} ${outside === 1 ? 'touches' : 'touch'} no test (a helper, a constant, a hook, an import?): the tests that use them aren't judged for it`,
        )
    }
    const { code, lines } = summarize(judgements, { files: testFiles, allowGreen, notes })
    say('')
    for (const line of lines) say(line)
    return code
  } finally {
    removeWorktree(root, dir)
  }
}

/** Removes a temporary worktree: the link to node_modules first (never what it points to), then the rest. */
function removeWorktree(root: string, dir: string) {
  try {
    unlinkSync(join(dir, 'node_modules'))
  } catch {
    // not made
  }
  try {
    execFileSync('git', ['worktree', 'remove', '--force', '--force', dir], { cwd: root, stdio: 'ignore' }) // twice: it is locked
  } catch {
    // Not a worktree (its add failed), or git could not remove it: the folder goes, and git forgets it.
    rmSync(dir, { recursive: true, force: true })
    try {
      execFileSync('git', ['worktree', 'prune'], { cwd: root, stdio: 'ignore' })
    } catch {
      // the folder is gone; git prunes it the next time
    }
  }
}

/**
 * When a process started, in clock ticks after boot: the 22nd field of /proc/<pid>/stat (counted after its name, which
 * is in parentheses and may hold any). With the pid it names one process: a pid may be taken again, not with the same
 * start. None without /proc (macOS).
 */
function startOf(pid: number) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    return stat.slice(stat.lastIndexOf(') ') + 2).split(' ')[19]
  } catch {
    return undefined
  }
}

/**
 * Whether the red check of a lock is still going: on Linux its pid with the start the lock names; for a lock that names
 * none (no /proc when it was made), its pid there and, on Linux, naming red-check.
 */
function redCheckRunning(pid: number, start: string | undefined) {
  if (start && existsSync('/proc/self/stat')) return startOf(pid) === start
  try {
    process.kill(pid, 0)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') return false
  }
  try {
    return readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('red-check')
  } catch {
    return true // no /proc (macOS): the process is there
  }
}

/**
 * The worktrees a red check that was killed left (its folder's name, locked with its pid, and that pid gone): a vitest
 * still running its tests there is stopped (a process whose program is that worktree's vitest.mjs; Linux only), then
 * the worktree goes.
 */
function removeLeftWorktrees(root: string, git: (args: string[]) => string, say: (line: string) => void) {
  for (const entry of git(['worktree', 'list', '--porcelain']).split('\n\n')) {
    const path = /^worktree (.+)$/m.exec(entry)?.[1]
    const [, pid, start] = /^locked red-check pid (\d+)(?: start (\d+))?$/m.exec(entry) ?? []
    if (!path || !pid || !basename(path).startsWith(prefix) || redCheckRunning(Number(pid), start)) continue
    const program = join(path, 'node_modules', 'vitest', 'vitest.mjs')
    let processes: string[] = []
    try {
      processes = readdirSync('/proc').filter((name) => /^\d+$/.test(name))
    } catch {
      // no /proc: nothing is stopped
    }
    for (const other of processes) {
      try {
        if (readFileSync(`/proc/${other}/cmdline`, 'utf8').split('\0')[1] === program) process.kill(Number(other), 'SIGTERM')
      } catch {
        // gone meanwhile, or not ours
      }
    }
    removeWorktree(root, path)
    say(`red-check: removed ${path}, left by a red check that was stopped (pid ${pid}).`)
  }
}

/** The real run: the worktree's vitest (the base's config, its global setup taking the test lock), its output shown. */
function vitest(dir: string, files: string[], reportFile: string, signal?: AbortSignal) {
  return new Promise<void>((done, failed) => {
    const child = spawn(
      process.execPath,
      [
        join(dir, 'node_modules', 'vitest', 'vitest.mjs'),
        'run',
        `--reporter=${join(dir, '.red-check-reporter.ts')}`,
        '--includeTaskLocation',
        '--silent',
        '--passWithNoTests',
        ...files.map((file) => join(dir, file)),
      ],
      { cwd: dir, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, RED_CHECK_REPORT: reportFile } },
    )
    const stop = () => child.kill('SIGTERM')
    signal?.addEventListener('abort', stop, { once: true })
    child.once('error', failed)
    child.once('close', () => {
      signal?.removeEventListener('abort', stop)
      done()
    })
  })
}

if (import.meta.main) {
  const stop = new AbortController()
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(name, () => stop.abort())
  try {
    process.exitCode = await redCheck(process.argv.slice(2), { signal: stop.signal })
  } catch (error) {
    console.error(error) // the check could not run: not 1, which says a test passed on the old code
    process.exitCode = 2
  }
}
