// The spec's citations. Code, tests, scripts and docs name the part of the spec they follow as
// `docs/reference/<file>.md, "<name>"` (docs/reference.md, the index, says so), possibly with more names after it
// (`, "<name>"` or `; "<name>"`) and wrapped over comment lines (`//`, ` * `, `#`, `--`, `>`). In every file git has
// (tracked, or new and not ignored; without .git, as in the Docker test stage, the tree but node_modules, dist,
// .claude/worktrees and .scratch):
// - a `docs/reference/<x>` names a file of the spec exactly (`.md` and case included), or the folder alone;
// - each name of a citation is a heading's whole text or a bold term of that file, `**<name>**` (a period or colon at
//   its end inside the bold allowed, as in `**Users and ownership.**`; code spans aside, whose asterisks are no bold);
//   not a word anywhere in the text, which points at no one place;
// - a quote after a file of the spec (past backticks, brackets, commas, colons and line breaks; a single quote after a
//   comma, semicolon or colon) makes it a citation, which must be written as above, or it fails as one the check
//   can't read;
// - docs/reference.md is the index only: a quote after it, or "in" before it, fails, as a section of the old spec;
// - a Markdown file's links to Markdown files reach a file, and none goes to an anchor of reference.md.
// And a file of the spec has at most 40 KB, a `##` section of it at most 12 KB: what an agent reads in one go. One that
// outgrows it is split, its parts moved whole.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const root = path.join(import.meta.dirname, '..')

/** A line break inside a comment: the next line's `//`, ` * `, `#`, `--` or `>` and the spaces around it. */
const lineBreak = String.raw`[ \t]*\n[ \t]*(?:\/\/+|\*(?![*/])|#+|--|>+)?[ \t]*`
const gap = String.raw`(?:${lineBreak}|[ \t]+)*`
const quoted = String.raw`"([^"\n]+(?:${lineBreak}[^"\n]+)*)"`
/** What may stand between a file and a quote that makes it a citation (a single quote only after `,`, `;` or `:`). */
const lead = new RegExp(String.raw`^(?:[\`)\],;:]|'s\b|${lineBreak}|[ \t]+)*(?:["“”]|(?<=[,;:]${gap})')`)
/** A citation, read from just after its file. */
const citation = new RegExp(String.raw`^,${gap}${quoted}((?:[,;]${gap}"[^"\n]+(?:${lineBreak}[^"\n]+)*")*)`)
/** Something named in the spec's folder: up to a space, a quote, a bracket or punctuation. */
const inSpecFolder = /docs\/reference\/([^\s"'`()[\]<>,;:“”]*[^\s"'`()[\]<>,;:“”.])?/g
const index = /(?<![\w./-])(?:docs\/)?reference\.md(?![\w/-])/g
const markdownLink = /\]\(([^)\s]+?\.md)(#[^)\s]*)?\)/g

const oneLine = (name: string) => name.replace(new RegExp(lineBreak, 'g'), ' ')
const lineOf = (text: string, at: number) => text.slice(0, at).split('\n').length

/** The headings' texts and the bold terms of a spec file, outside its code blocks and code spans. */
function namesIn(spec: string) {
  const names = new Set<string>()
  let inCode = false
  const prose: string[] = []
  for (const line of spec.split('\n')) {
    if (/^\s*```/.test(line)) inCode = !inCode
    else if (!inCode) prose.push(line)
  }
  for (const line of prose) {
    const heading = /^#{1,6}[ \t]+(.+?)[ \t]*$/.exec(line)
    if (heading) names.add(heading[1])
  }
  const withoutCodeAsterisks = prose.join('\n').replace(/`[^`\n]*`/g, (span) => span.replaceAll('*', ''))
  for (const [, bold] of withoutCodeAsterisks.matchAll(/\*\*([^*]+?)\*\*/g)) names.add(bold.replace(/\s+/g, ' ').replace(/[.:]$/, ''))
  return names
}

/** What is wrong with the citations and links in `files` (path from the root → text; the spec among them). */
function citationProblems(files: Map<string, string>) {
  const names = new Map<string, Set<string>>()
  for (const [file, text] of files) if (/^docs\/reference\/[^/]+\.md$/.test(file)) names.set(path.posix.basename(file, '.md'), namesIn(text))
  const problems: string[] = []
  for (const [file, text] of files) {
    const problem = (at: number, what: string) => problems.push(`${file}:${lineOf(text, at)}: ${what}`)
    for (const match of text.matchAll(inSpecFolder)) {
      const named = match[1]
      if (named === undefined) continue // the folder itself, or docs/reference/<file>.md
      const specFile = /^(.+)\.md$/.exec(named)?.[1]
      const specNames = specFile === undefined ? undefined : names.get(specFile)
      if (specNames === undefined) {
        problem(match.index, `docs/reference/${named} doesn't exist`)
        continue
      }
      const after = text.slice(match.index + match[0].length)
      if (!lead.test(after)) continue // named alone
      const cited = citation.exec(after)
      if (cited === null || lead.test(after.slice(cited[0].length))) {
        problem(match.index, `a citation the check can't read: write it as docs/reference/${named}, "Name"`)
        continue
      }
      const more = [...cited[2].matchAll(/"([^"]+)"/g)].map(([, name]) => name)
      for (const name of [cited[1], ...more].map(oneLine))
        if (!specNames.has(name)) problem(match.index, `"${name}" is no heading or bold term of docs/reference/${named}`)
    }
    for (const match of text.matchAll(index)) {
      const after = text.slice(match.index + match[0].length)
      if (lead.test(after) || /\bin[ \t]+`?$/.test(text.slice(0, match.index))) problem(match.index, 'cites docs/reference.md, the spec before its split')
    }
    if (file.endsWith('.md'))
      for (const match of text.matchAll(markdownLink)) {
        const [, target, anchor] = match
        if (/^[a-z]+:|^\//.test(target)) continue // another site, or a path of the server
        const linked = path.posix.normalize(path.posix.join(path.posix.dirname(file), target))
        if (!files.has(linked)) problem(match.index, `links to ${linked}, which doesn't exist`)
        else if (linked === 'docs/reference.md' && anchor)
          problem(match.index, 'links to an anchor of docs/reference.md: its sections are files of docs/reference/ now')
      }
  }
  return problems
}

const fileCap = 40 * 1024
const sectionCap = 12 * 1024

/** The spec's files, and the `##` sections in them, that are over their size (bytes, as UTF-8). */
function sizeProblems(files: Map<string, string>) {
  const problems: string[] = []
  const measure = (what: string, text: string, cap: number) => {
    const size = Buffer.byteLength(text)
    if (size > cap) problems.push(`${what} has ${size} bytes, over the ${cap} allowed: split it`)
  }
  for (const [file, text] of files) {
    if (!/^docs\/reference\/[^/]+\.md$/.test(file)) continue
    measure(file, text, fileCap)
    let inCode = false
    let section: string[] | undefined
    const close = () => section && measure(`${file}, "${section[0].slice(3).trim()}"`, section.join('\n'), sectionCap)
    for (const line of text.split('\n')) {
      if (/^\s*```/.test(line)) inCode = !inCode
      if (!inCode && /^##? /.test(line)) {
        close()
        section = line.startsWith('## ') ? [] : undefined
      }
      section?.push(line)
    }
    close()
  }
  return problems
}

/**
 * The repository's text files (path from `dir` → text), but this one, whose examples are made up: git's (tracked, and
 * new ones it doesn't ignore), or without .git (the Docker test stage, holding what .dockerignore lets in) every file
 * but those of node_modules and dist, which the stage adds, and of .claude/worktrees and .scratch, agents' checkouts and
 * plans that a local build may carry in.
 */
function repositoryFiles(dir: string) {
  let list: string[]
  if (existsSync(path.join(dir, '.git'))) {
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
    const git = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: dir, env, encoding: 'utf8' })
    if (git.status !== 0) throw new Error(`git ls-files: ${git.stderr}`)
    list = git.stdout.split('\0').filter((file) => file && existsSync(path.join(dir, file))) // a file deleted but not yet staged is gone
  } else {
    const walk = (sub: string): string[] =>
      readdirSync(path.join(dir, sub), { withFileTypes: true }).flatMap((entry) => {
        const file = sub ? `${sub}/${entry.name}` : entry.name
        if (['node_modules', 'dist', '.claude/worktrees', '.scratch'].includes(file)) return []
        return entry.isDirectory() ? walk(file) : entry.isFile() ? [file] : []
      })
    list = walk('')
  }
  const files = new Map<string, string>()
  for (const file of list) {
    if (file === 'scripts/spec-citations.test.ts') continue
    const text = readFileSync(path.join(dir, file), 'utf8')
    if (!text.includes('\u0000')) files.set(file, text) // not a picture or a font
  }
  return files
}

const accounts = [
  '# Accounts and sign-in',
  '',
  '## The API',
  '',
  '**Users and ownership.** Everything …',
  '**API tokens** (`api-tokens.ts`): a way in.',
  '',
].join('\n')
const develop =
  '# Develop\n\n```sh\n# Deploy\n```\n\nThe word Deploy, in passing. The tests: `shared/**/*.test.ts` and `client/**`.\n\n**Red check** (`red-check.ts`).\n'
const spec: [string, string][] = [
  ['docs/reference.md', '# How Pumpernickel works\n\n- [Accounts and sign-in](reference/accounts.md)\n'],
  ['docs/reference/accounts.md', accounts],
  ['docs/reference/develop.md', develop],
  ['README.md', 'Read [the spec](docs/reference.md).\n'],
]
const problemsOf = (text: string, file = 'server/x.ts') => citationProblems(new Map([...spec, [file, text]]))
const unreadable = (line: number, file = 'accounts') => `server/x.ts:${line}: a citation the check can't read: write it as docs/reference/${file}.md, "Name"`

test("a citation holds when its file has its names as headings or bold terms, a bold term's period aside", () => {
  expect(problemsOf('// (docs/reference/accounts.md, "Accounts and sign-in", "API tokens"): a token.')).toEqual([])
  expect(problemsOf('// (docs/reference/accounts.md, "The API"; docs/reference/accounts.md, "Users and ownership")')).toEqual([])
  expect(problemsOf('See docs/reference/develop.md alone, and `docs/reference/` or docs/reference/<file>.md.')).toEqual([])
})

test('a citation wrapped over comment lines is read as one, whatever marks the comment', () => {
  expect(problemsOf('// The routes (docs/reference/accounts.md, "Accounts\n// and sign-in", has them):')).toEqual([])
  expect(problemsOf('/**\n * The tokens (docs/reference/accounts.md,\n * "API tokens"): them.\n */')).toEqual([])
  expect(problemsOf('// The tokens (docs/reference/accounts.md, "Accounts and sign-in",\n// "API token"): them.')).toEqual([
    'server/x.ts:1: "API token" is no heading or bold term of docs/reference/accounts.md',
  ])
  expect(problemsOf('> The tokens (docs/reference/accounts.md,\n> "API token").')).toEqual([
    'server/x.ts:1: "API token" is no heading or bold term of docs/reference/accounts.md',
  ])
  expect(problemsOf('-- The tokens (docs/reference/accounts.md,\n-- "API token").')).toEqual([
    'server/x.ts:1: "API token" is no heading or bold term of docs/reference/accounts.md',
  ])
})

test("a citation fails when its file doesn't exist or a name isn't a heading or bold term of it", () => {
  expect(problemsOf('// (docs/reference/training.md, "How it counts")')).toEqual(["server/x.ts:1: docs/reference/training.md doesn't exist"])
  expect(problemsOf('x\n// (docs/reference/accounts.md, "Passkeys")')).toEqual([
    'server/x.ts:2: "Passkeys" is no heading or bold term of docs/reference/accounts.md',
  ])
  // A word in passing, or a line of a code block, is no place to point at.
  expect(problemsOf('// (docs/reference/develop.md, "Develop", "Deploy")')).toEqual([
    'server/x.ts:1: "Deploy" is no heading or bold term of docs/reference/develop.md',
  ])
  // Names and files are exact, case and all; a ;-separated name is checked as a ,-separated one.
  expect(problemsOf('// (docs/reference/accounts.md, "api tokens")')).toEqual([
    'server/x.ts:1: "api tokens" is no heading or bold term of docs/reference/accounts.md',
  ])
  expect(problemsOf('// (docs/reference/accounts.md, "API tokens"; "Passkeys")')).toEqual([
    'server/x.ts:1: "Passkeys" is no heading or bold term of docs/reference/accounts.md',
  ])
  expect(problemsOf('// (docs/reference/Accounts.md, "API tokens")')).toEqual(["server/x.ts:1: docs/reference/Accounts.md doesn't exist"])
  expect(problemsOf('// (docs/reference/accounts, "API tokens")')).toEqual(["server/x.ts:1: docs/reference/accounts doesn't exist"])
})

test('a bold term is found past code spans that hold asterisks', () => {
  expect(problemsOf('// (docs/reference/develop.md, "Red check")')).toEqual([])
})

test("a citation written another way fails as one the check can't read", () => {
  expect(problemsOf('// (docs/reference/accounts.md "API tokens")')).toEqual([unreadable(1)])
  expect(problemsOf('// (`docs/reference/accounts.md`, "API tokens")')).toEqual([unreadable(1)])
  expect(problemsOf('// (docs/reference/accounts.md, “API tokens”)')).toEqual([unreadable(1)])
  expect(problemsOf('See [it](docs/reference/accounts.md), "API tokens".', 'notes.md')).toEqual([
    'notes.md:1: a citation the check can\'t read: write it as docs/reference/accounts.md, "Name"',
  ])
  expect(problemsOf('// (docs/reference/accounts.md, "API tokens", “Passkeys”)')).toEqual([unreadable(1)])
  expect(problemsOf("// (docs/reference/accounts.md, 'API tokens')")).toEqual([unreadable(1)])
  expect(problemsOf('// (docs/reference/accounts.md: "API tokens")')).toEqual([unreadable(1)])
  // A path in a string, and a cited name followed by a colon, are no such thing.
  expect(problemsOf('const page = \'docs/reference/accounts.md\'\n// (docs/reference/accounts.md, "The API": its routes)')).toEqual([])
})

test('docs/reference.md is only the index: a name after it, or "in" before it, fails, in docs/ too', () => {
  const old = (line: number, file = 'server/x.ts') => `${file}:${line}: cites docs/reference.md, the spec before its split`
  expect(problemsOf('// (docs/reference.md, "Accounts and sign-in")')).toEqual([old(1)])
  expect(problemsOf('// (scripts/deploy.ts; docs/reference.md,\n// "Develop")')).toEqual([old(1)])
  expect(problemsOf('// docs/reference.md\'s "Develop" says so')).toEqual([old(1)])
  expect(problemsOf('// Holidays (see Holidays in docs/reference.md): a week')).toEqual([old(1)])
  expect(problemsOf('(docs/reference.md, "Develop")', 'docs/notes.md')).toEqual([old(1, 'docs/notes.md')])
  expect(problemsOf('Its index, docs/reference.md, lists the files; `docs/reference/` (its index: `docs/reference.md`).')).toEqual([])
})

test("a Markdown file's links to Markdown files reach a file, and none to an anchor of the old spec", () => {
  expect(problemsOf('[a](reference/accounts.md), [b](../README.md#x), [c](reference.md), [d](#here), [e](https://e.org/f.md)', 'docs/x.md')).toEqual([])
  expect(problemsOf('See [Rate limits](reference/rate-limits.md).\n[x](reference.md#rate-limits)', 'docs/x.md')).toEqual([
    "docs/x.md:1: links to docs/reference/rate-limits.md, which doesn't exist",
    'docs/x.md:2: links to an anchor of docs/reference.md: its sections are files of docs/reference/ now',
  ])
})

test('a file of the spec over 40 KB fails, and a ## section of one over 12 KB, counted in bytes', () => {
  const sizes = (text: string, file = 'docs/reference/x.md') => sizeProblems(new Map([[file, text]]))
  expect(sizes('x'.repeat(40_960))).toEqual([])
  expect(sizes('ä'.repeat(20_481))).toEqual(['docs/reference/x.md has 40962 bytes, over the 40960 allowed: split it'])
  // "## Long\n" is 8 bytes, so 12,280 more fill a section; the next heading ends it, a # in a code block doesn't.
  expect(sizes(`# X\n\n## Long\n${'x'.repeat(12_280)}\n## Next\n${'x'.repeat(9_000)}`)).toEqual([])
  expect(sizes(`# X\n\n## Long\n${'x'.repeat(12_281)}\n## Next\n`)).toEqual(['docs/reference/x.md, "Long" has 12289 bytes, over the 12288 allowed: split it'])
  expect(sizes(`## Long\n\`\`\`\n## a\n\`\`\`\n${'x'.repeat(12_280)}`)).toHaveLength(1)
  expect(sizes('x'.repeat(50_000), 'docs/self-hosting.md')).toEqual([])
})

describe('the files it reads', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'spec-citations-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))
  const put = (file: string, text = 'x\n') => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), text)
  }

  test("in a git repository, git's files: tracked, and new ones it doesn't ignore", () => {
    put('.gitignore', 'data\nnode_modules\n')
    for (const file of ['client/data/DataPage.tsx', 'data/training.db', 'node_modules/x/index.js', 'README.md']) put(file)
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
    const git = (...args: string[]) => spawnSync('git', args, { cwd: dir, env: { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } })
    git('init', '--quiet')
    git('add', '--force', 'client/data/DataPage.tsx')
    expect([...repositoryFiles(dir).keys()].sort()).toEqual(['.gitignore', 'README.md', 'client/data/DataPage.tsx'])
  })

  test('without .git (the Docker test stage: what .dockerignore lets in), the tree but node_modules, dist and scratch', () => {
    put('.gitignore', 'data\nnode_modules\ndist\n')
    for (const file of ['client/data/DataPage.tsx', 'dist/index.html', 'node_modules/x/index.js', 'README.md']) put(file)
    // Agents' worktrees and plans, which a local docker build may carry in: not the repository's.
    for (const file of ['.claude/worktrees/agent-1/server/x.ts', '.scratch/plan.md', '.claude/skills/run-app/SKILL.md']) put(file)
    put('docs/screenshots/today.png', 'PNG\u0000')
    expect([...repositoryFiles(dir).keys()].sort()).toEqual(['.claude/skills/run-app/SKILL.md', '.gitignore', 'README.md', 'client/data/DataPage.tsx'])
  })
})

test("the repository's citations of the spec all hold", () => {
  expect(citationProblems(repositoryFiles(root))).toEqual([])
})

test("the spec's files are short enough to read in one go", () => {
  expect(sizeProblems(repositoryFiles(root))).toEqual([])
})
