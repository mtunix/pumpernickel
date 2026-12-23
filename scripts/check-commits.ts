// npm run commits:check: commit messages follow CLAUDE.md, "Commits" (the rules are in messageProblems). Usage:
//   node scripts/check-commits.ts [<revision>…]        the commits of a range for git log, by default origin/dev..HEAD
//   node scripts/check-commits.ts --ci                 what a GitHub push or pull request brings (ciRange), from the
//                                                      event GITHUB_EVENT_NAME and GITHUB_EVENT_PATH describe
//   node scripts/check-commits.ts --message-file <f>   one message, as the commit-msg hook gets it (.githooks/commit-msg)
// It exits with 1 when a commit breaks a rule and with 2 on a usage or git error. Commits by bots (an author ending in
// "[bot]", as dependabot[bot]) are not checked: their messages are the tool's, not written by the rules.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const subjectLength = 72
const lineLength = 100
/** Folded into the commit they name by git rebase --autosquash, before the push. */
const folding = /^(fixup|squash|amend)! /
/** A line that is one URL: alone, after a list's dash, or after a reference's label ("[1]: "). */
const oneUrl = /^\s*(?:[-*] +|\[[^\]]+\]: +)?<?[a-z][a-z0-9+.-]*:\/\/\S+$/i
/** Code: indented by 4 spaces or a tab. */
const code = /^(?: {4}|\t)/
const fence = /^\s*(`{3,}|~{3,})/
/**
 * Lines that credit a tool or a co-author, as agents add them: a trailer, or a footer that is only "Generated with" and
 * a link ("🤖 Generated with [Claude Code](https://…)", Claude Code's). A sentence that starts so is no footer.
 */
const attribution = [/^\s*(?:co-authored|assisted|generated)-by\s*:/i, /^\W*generated (?:with|by) \[[^\]]+\]\(\S+\)\s*$/i]

/** Characters (code points, after composing: "a" and a combining diaeresis are one "ä"), not bytes or UTF-16 units. */
const length = (text: string) => [...text.normalize('NFC')].length

/** The lines of the fenced blocks, their fences included. A fence that never closes makes no block. */
function fencedLines(lines: string[]) {
  const fenced = new Set<number>()
  let open: { at: number; marker: string } | undefined
  lines.forEach((line, index) => {
    const marker = fence.exec(line)?.[1]
    if (index === 0 || !marker) return
    if (!open) open = { at: index, marker }
    else if (marker.startsWith(open.marker) && line.trim() === marker) {
      for (let at = open.at; at <= index; at++) fenced.add(at)
      open = undefined
    }
  })
  return fenced
}

/**
 * The rules a message breaks, as sentences (none: it passes). The message is the commit's as git keeps it
 * (git log --format=%B). With hook, as the commit-msg hook checks a commit being made: a fixup! or squash! commit goes
 * through (it is folded in before the push), and an amend! commit's new message, after its first blank line, is
 * checked.
 */
export function messageProblems(message: string, { hook = false }: { hook?: boolean } = {}): string[] {
  const lines = message.replace(/\n+$/, '').split('\n')
  const subject = lines[0]
  const folds = folding.exec(subject)?.[1]
  if (folds && !hook) return [`${folds === 'amend' ? 'an' : 'a'} ${folds}! commit: fold it in before pushing (git rebase --autosquash, CLAUDE.md "Commits")`]
  if (folds === 'amend') return messageProblems(lines.slice(2).join('\n'))
  if (folds) return []

  const problems: string[] = []
  if (!subject.trim()) problems.push('the subject is empty')
  if (length(subject) > subjectLength) problems.push(`the subject is ${length(subject)} characters long (at most ${subjectLength})`)
  if (subject.endsWith('.')) problems.push('the subject ends with a period')
  if (lines.length === 1) problems.push('no body: a blank line and a body follow the subject')
  else if (lines[1] !== '') problems.push('the second line is not blank')

  const fenced = fencedLines(lines)
  lines.forEach((line, index) => {
    if (index === 0) return
    const number = index + 1
    if (length(line) > lineLength && !fenced.has(index) && !oneUrl.test(line) && !code.test(line))
      problems.push(`line ${number} is ${length(line)} characters long (at most ${lineLength})`)
    // In a fenced block too: a block is no place to hide one.
    if (attribution.some((pattern) => pattern.test(line))) problems.push(`line ${number} is an attribution line: ${line.trim()}`)
  })
  return problems
}

/**
 * What git keeps of a message file it hands the commit-msg hook. Always: no trailing whitespace, no blank lines at the
 * start or the end and no two in a row. When an editor wrote the message (git's --cleanup=strip) also nothing from the
 * scissors line on and no comment lines. The hook can't ask git which it was, so it goes by what git writes for an
 * editor: a scissors line, or its hint, which names the comment character in quotes in every language ("Lines starting
 * with '#' will be ignored"). A message given with -m or -F has neither and keeps its lines that start with "#" (an
 * issue number), as git does. (An editor's message without git's hint, as with commit.status=false, keeps its comment
 * lines here; git drops them.)
 */
export function keptByGit(text: string, commentChar = '#') {
  const lines = text.split('\n')
  const comment = (line: string) => line.startsWith(commentChar)
  const scissors = lines.findIndex((line) => comment(line) && line.slice(commentChar.length).trim() === '------------------------ >8 ------------------------')
  const fromEditor = scissors !== -1 || lines.some((line) => comment(line) && line.includes(`'${commentChar}'`))
  const kept = (scissors === -1 ? lines : lines.slice(0, scissors)).filter((line) => !(fromEditor && comment(line))).map((line) => line.trimEnd())
  const cleaned = kept.filter((line, index) => line !== '' || (index > 0 && kept[index - 1] !== ''))
  while (cleaned[0] === '') cleaned.shift()
  while (cleaned.at(-1) === '') cleaned.pop()
  return `${cleaned.join('\n')}\n`
}

export type CiRange = { revisions: string[]; note?: string } | { nothing: string }

const commitSha = (value: unknown) => {
  if (typeof value !== 'string' || !/^[0-9a-f]{40}$/.test(value)) throw new Error(`Not a commit: ${String(value)}`)
  return value
}
const zero = /^0{40}$/
/**
 * Every branch on the remote but the one given, as the clone has it (actions/checkout with fetch-depth: 0 fetches them
 * all). origin/HEAD is no branch: a symref to master there would hide every commit of a push to master.
 */
const branchesBut = (branch?: string) => [
  '--exclude=refs/remotes/origin/HEAD',
  ...(branch ? [`--exclude=refs/remotes/origin/${branch}`] : []),
  '--glob=refs/remotes/origin/*',
]

/**
 * The git log revisions of the commits a GitHub event brings, which CI checks, from the event's payload
 * (GITHUB_EVENT_PATH). Each commit is checked once, when it first reaches the repository: a commit already on another
 * branch was checked when it got there, and one that broke a rule then stays as it is (pushed history is never
 * rewritten), so it fails no later run.
 * - A push: the new tip's commits that are not in the old tip (before) nor on another branch. Not before..after alone:
 *   a release moves master to a commit of dev, and those commits came to dev before. A new branch has no old tip; after
 *   a force-push the clone may not have it (it is on no branch any more): then the commits on no other branch.
 * - A pull request: the head's commits that are not in the base nor on any branch of the repository, that is a fork's:
 *   a branch of the repository was checked on its push.
 * The limits: a commit that is on a second branch by the time this run fetches (pushed to two branches at once, or to
 * another soon after) is found there and checked by no run; and a push with "[skip ci]" (or "[ci skip]", "[no ci]",
 * "[skip actions]", "[actions skip]") in a message starts no workflow, and the next push's range starts at its tip, so
 * its commits are never checked.
 */
export function ciRange(eventName: string, event: unknown, hasCommit: (sha: string) => boolean): CiRange {
  const payload = (event ?? {}) as Record<string, unknown>
  if (eventName === 'pull_request') {
    const { base, head } = (payload.pull_request ?? {}) as { base?: { sha?: unknown }; head?: { sha?: unknown } }
    const tip = commitSha(head?.sha)
    const baseSha = commitSha(base?.sha)
    return { revisions: [tip, '--not', ...(hasCommit(baseSha) ? [baseSha] : []), ...branchesBut()] }
  }
  if (eventName !== 'push') throw new Error(`Not a push or a pull request: ${eventName}`)

  const ref = String(payload.ref)
  if (!ref.startsWith('refs/heads/')) throw new Error(`Not a push to a branch: ${ref}`)
  if (payload.deleted === true || zero.test(String(payload.after))) return { nothing: 'The push deleted a branch.' }
  const branch = ref.slice('refs/heads/'.length)
  const tip = commitSha(payload.after)
  const before = payload.before === undefined || zero.test(String(payload.before)) ? undefined : commitSha(payload.before)
  const otherBranches = branchesBut(branch)
  if (before && !hasCommit(before))
    return {
      revisions: [tip, '--not', ...otherBranches],
      note: `The branch's old tip ${before} is not in the clone (a force-push?): checking its commits that are on no other branch.`,
    }
  return { revisions: [tip, '--not', ...(before ? [before] : []), ...otherBranches] }
}

function git(args: string[]) {
  return spawnSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
}

const commits = (count: number) => `${count} commit${count === 1 ? '' : 's'}`

/** Checks the commits git log lists for these revisions, prints what breaks the rules, and returns the exit code. */
function checkCommits(revisions: string[]) {
  // -z: a NUL after each commit; the fields apart by a unit separator, which no message has.
  const log = git(['log', '-z', '--reverse', '--no-show-signature', '--format=%H%x1f%an%x1f%B', ...revisions])
  if (log.status !== 0) {
    process.stderr.write(log.stderr || `git log ${revisions.join(' ')} failed\n`)
    return 2
  }
  const entries = log.stdout
    .split('\0')
    .filter(Boolean)
    .map((entry) => {
      const [sha, author, message] = entry.replace(/^\n/, '').split('\x1f')
      return { sha, author, message }
    })
  const checked = entries.filter(({ author }) => !author.endsWith('[bot]'))
  const bots = entries.length - checked.length
  const skipped = bots ? `; ${bots} by ${bots === 1 ? 'a bot' : 'bots'} not checked` : ''
  if (!checked.length) {
    console.log(`No commits to check${skipped}.`)
    return 0
  }
  let failing = 0
  for (const { sha, message } of checked) {
    const problems = messageProblems(message)
    if (!problems.length) continue
    failing++
    console.log(`${sha.slice(0, 7)} ${message.split('\n')[0]}`)
    for (const problem of problems) console.log(`  - ${problem}`)
  }
  if (failing) {
    console.log(
      `${failing} of ${commits(checked.length)} ${failing === 1 ? 'breaks' : 'break'} the rules for commit messages (CLAUDE.md, "Commits")${skipped}.`,
    )
    return 1
  }
  console.log(`${commits(checked.length)} ${checked.length === 1 ? 'follows' : 'follow'} the rules for commit messages${skipped}.`)
  return 0
}

/** The commit-msg hook: the message being committed, as git will keep it. */
function checkMessageFile(file: string) {
  const configured = ['core.commentString', 'core.commentChar'].map((key) => git(['config', '--get', key]).stdout.trim()).find(Boolean)
  // "auto" picks a character the message doesn't start a line with; "#" is git's default and what it usually picks.
  const commentChar = configured && configured !== 'auto' ? configured : '#'
  const problems = messageProblems(keptByGit(readFileSync(file, 'utf8'), commentChar), { hook: true })
  if (!problems.length) return 0
  process.stderr.write(`The commit message breaks the rules (CLAUDE.md, "Commits"):\n${problems.map((problem) => `  - ${problem}\n`).join('')}`)
  return 1
}

function checkCi() {
  const eventName = process.env.GITHUB_EVENT_NAME
  const eventPath = process.env.GITHUB_EVENT_PATH
  if (!eventName || !eventPath) throw new Error('--ci needs GITHUB_EVENT_NAME and GITHUB_EVENT_PATH (GitHub Actions sets them)')
  // A shallow clone has neither the other branches nor the old tip: the range would quietly hold less than it should.
  if (git(['rev-parse', '--is-shallow-repository']).stdout.trim() !== 'false') throw new Error('--ci needs the whole history: check out with fetch-depth: 0')
  const range = ciRange(eventName, JSON.parse(readFileSync(eventPath, 'utf8')), (sha) => git(['cat-file', '-e', `${sha}^{commit}`]).status === 0)
  if ('nothing' in range) {
    console.log(range.nothing)
    return 0
  }
  if (range.note) console.log(range.note)
  return checkCommits(range.revisions)
}

const usage = 'Usage: node scripts/check-commits.ts [<revision>…] | --ci | --message-file <file>'

if (import.meta.main) {
  const args = process.argv.slice(2)
  try {
    if (args[0] === '--ci' && args.length === 1) process.exitCode = checkCi()
    else if (args[0] === '--message-file' && args.length === 2) process.exitCode = checkMessageFile(args[1])
    else if (args.some((arg) => arg.startsWith('--'))) {
      console.error(usage)
      process.exitCode = 2
    } else process.exitCode = checkCommits(args.length ? args : ['origin/dev..HEAD'])
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 2
  }
}
