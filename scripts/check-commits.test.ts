import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ciRange, keptByGit, messageProblems } from './check-commits.ts'

const script = path.join(import.meta.dirname, 'check-commits.ts')
const hooks = path.join(import.meta.dirname, '..', '.githooks')

/** A message as `git log --format=%B` gives it: the lines, then a newline. */
const message = (...lines: string[]) => `${lines.join('\n')}\n`
const body = 'Why, how, the numbers measured, the files that matter.'

describe('the rules for one message (CLAUDE.md, "Commits")', () => {
  test('a message as CLAUDE.md asks for passes', () => {
    // c49974c, which also shows that a body line starting with a header ("X-Powered-By: …") is no attribution.
    const securityHeaders = message(
      'Send security headers with every answer',
      '',
      'A security review found answers without nosniff, a referrer policy or a frame policy, and with',
      "X-Powered-By: Express. Now every answer, from the API, the built app's files, refusals and",
      'downloads, carries:',
      '',
      '- X-Content-Type-Options: nosniff',
      '- Referrer-Policy: same-origin',
    )
    expect(messageProblems(securityHeaders)).toEqual([])
  })

  test('the subject: at most 72 characters, not bytes, and no period at the end', () => {
    expect(messageProblems(message('x'.repeat(72), '', body))).toEqual([])
    expect(messageProblems(message('ä'.repeat(72), '', body))).toEqual([])
    // An "ä" written as "a" and a combining diaeresis (as macOS file names have it) is one character too.
    expect(messageProblems(message('a\u0308'.repeat(72), '', 'o\u0308'.repeat(100)))).toEqual([])
    expect(messageProblems(message('x'.repeat(73), '', body))).toEqual(['the subject is 73 characters long (at most 72)'])
    expect(messageProblems(message('Serve hashed assets as immutable.', '', body))).toEqual(['the subject ends with a period'])
    expect(messageProblems(message('', '', body))).toEqual(['the subject is empty'])
  })

  test('then a blank line and a body', () => {
    expect(messageProblems(message('Serve hashed assets as immutable'))).toEqual(['no body: a blank line and a body follow the subject'])
    expect(messageProblems(message('Serve hashed assets as immutable', body))).toEqual(['the second line is not blank'])
  })

  test('the body is wrapped at 100 characters', () => {
    expect(messageProblems(message('Wrap the body', '', 'x'.repeat(100), 'ö'.repeat(100)))).toEqual([])
    expect(messageProblems(message('Wrap the body', '', body, '', 'x'.repeat(101)))).toEqual(['line 5 is 101 characters long (at most 100)'])
  })

  test('a line that is one URL, a line of code and a fenced block may be longer', () => {
    const url = `https://example.org/${'x'.repeat(100)}`
    const long = 'y'.repeat(120)
    expect(messageProblems(message('Keep long lines that must be long', '', url, `- ${url}`, `[1]: ${url}`, `    ${long}`, `\t${long}`))).toEqual([])
    expect(messageProblems(message('Keep long lines that must be long', '', '```sh', long, '```', '~~~', long, '~~~'))).toEqual([])
    // After the block, lines count again; a URL in a sentence is no line that is one URL.
    expect(messageProblems(message('Keep long lines that must be long', '', '```', long, '```', long, `See ${url}`))).toEqual([
      'line 6 is 120 characters long (at most 100)',
      'line 7 is 124 characters long (at most 100)',
    ])
    // A fence that never closes is no block: its lines count as any other.
    expect(messageProblems(message('Keep long lines that must be long', '', '```', long, body))).toEqual(['line 4 is 120 characters long (at most 100)'])
  })

  test('no attribution lines', () => {
    expect(messageProblems(message('Add the holiday plan', '', body, '', 'Co-Authored-By: Claude <noreply@anthropic.com>'))).toEqual([
      'line 5 is an attribution line: Co-Authored-By: Claude <noreply@anthropic.com>',
    ])
    expect(messageProblems(message('Add the holiday plan', '', body, '', '🤖 Generated with [Claude Code](https://claude.com/claude-code)'))).toEqual([
      'line 5 is an attribution line: 🤖 Generated with [Claude Code](https://claude.com/claude-code)',
    ])
    expect(messageProblems(message('Add the holiday plan', '', body, 'assisted-by: an agent'))).toEqual([
      'line 4 is an attribution line: assisted-by: an agent',
    ])
    // In a fenced block too, closed or not.
    expect(messageProblems(message('Add the holiday plan', '', '```', 'Co-Authored-By: Claude <noreply@anthropic.com>', '```'))).toEqual([
      'line 4 is an attribution line: Co-Authored-By: Claude <noreply@anthropic.com>',
    ])
    expect(messageProblems(message('Add the holiday plan', '', body, '```', '', 'Co-Authored-By: Claude <noreply@anthropic.com>'))).toEqual([
      'line 6 is an attribution line: Co-Authored-By: Claude <noreply@anthropic.com>',
    ])
    // A sentence that starts so is no footer.
    expect(
      messageProblems(message('Add the holiday plan', '', 'Generated by Claude Code from the plan, the starter data was then', 'checked by hand.')),
    ).toEqual([])
  })

  test('a merge commit follows the same rules', () => {
    // f1272ef, from before the rules: its subject is the whole story.
    const phase3 =
      'Merge phase 3: password login (sessions on a device cookie, CSRF, setup link, CLI sign-in link; sign-in pages, per-person storage on the device)'
    expect(messageProblems(message(phase3, '', body))).toEqual(['the subject is 144 characters long (at most 72)'])
    expect(messageProblems(message("Merge branch 'holiday' into dev"))).toEqual(['no body: a blank line and a body follow the subject'])
  })

  test('a fixup!, squash! or amend! commit is folded in before it is pushed', () => {
    expect(messageProblems(message('fixup! Add the holiday plan', '', body))).toEqual([
      'a fixup! commit: fold it in before pushing (git rebase --autosquash, CLAUDE.md "Commits")',
    ])
    expect(messageProblems(message('squash! Add the holiday plan', '', body))).toEqual([
      'a squash! commit: fold it in before pushing (git rebase --autosquash, CLAUDE.md "Commits")',
    ])
    expect(messageProblems(message('amend! Add the holiday plan', '', body))).toEqual([
      'an amend! commit: fold it in before pushing (git rebase --autosquash, CLAUDE.md "Commits")',
    ])
  })

  test('the hook lets fixup! and squash! commits through, and checks the message an amend! commit brings', () => {
    // git commit --fixup writes no body; the subject may pass 72 as it is the folded commit's with "fixup! " before it.
    expect(messageProblems(message(`fixup! ${'x'.repeat(72)}`), { hook: true })).toEqual([])
    expect(messageProblems(message('squash! Add the holiday plan', '', 'x'.repeat(120)), { hook: true })).toEqual([])
    expect(messageProblems(message('amend! Add the holiday plan', '', 'Add the holiday plan', '', body), { hook: true })).toEqual([])
    expect(messageProblems(message('amend! Add the holiday plan', '', 'Add the holiday plan.', body), { hook: true })).toEqual([
      'the subject ends with a period',
      'the second line is not blank',
    ])
    // Everything else as in a range.
    expect(messageProblems(message('Add the holiday plan.', '', body), { hook: true })).toEqual(['the subject ends with a period'])
  })

  test('the hook reads the message as git keeps it from an editor: no comments, nothing below the scissors, whitespace cleaned up', () => {
    const file = [
      '',
      'Add the holiday plan   ',
      '',
      '',
      body,
      '# Please enter the commit message for your changes. Lines starting',
      "# with '#' will be ignored, and an empty message aborts the commit.",
      '',
      '# ------------------------ >8 ------------------------',
      '# Do not modify or remove the line above.',
      'diff --git a/x b/x',
      '+'.repeat(200),
      '',
    ].join('\n')
    expect(keptByGit(file)).toBe(message('Add the holiday plan', '', body))
    // git's hint in another language, with another comment character: it names the character in quotes.
    const german = ['Add the holiday plan', '', body, "; Bitte geben Sie eine Commit-Beschreibung ein. Zeilen, die mit ';'", '; beginnen, werden ignoriert.']
    expect(keptByGit(german.join('\n'), ';')).toBe(message('Add the holiday plan', '', body))
  })

  test('a message given with -m or -F keeps its lines that start with the comment character, as git does', () => {
    expect(keptByGit('Add z\n\n#12 is the issue this closes.\n')).toBe(message('Add z', '', '#12 is the issue this closes.'))
  })
})

describe('the range CI checks: what the push or pull request brings', () => {
  const before = 'b'.repeat(40)
  const after = 'a'.repeat(40)
  const zero = '0'.repeat(40)
  const everything = () => true
  // origin/HEAD is no branch: a symref to master would hide a push to master.
  const otherBranches = (branch: string) => ['--exclude=refs/remotes/origin/HEAD', `--exclude=refs/remotes/origin/${branch}`, '--glob=refs/remotes/origin/*']

  test('a push to a branch: its commits not in its old tip nor on another branch', () => {
    // Not before..after alone: a release moves master to a commit of dev, and dev's commits were checked when they came.
    expect(ciRange('push', { ref: 'refs/heads/dev', before, after }, everything)).toEqual({
      revisions: [after, '--not', before, ...otherBranches('dev')],
    })
    expect(ciRange('push', { ref: 'refs/heads/dependabot/npm_and_yarn/dev/x', before, after }, everything)).toEqual({
      revisions: [after, '--not', before, ...otherBranches('dependabot/npm_and_yarn/dev/x')],
    })
  })

  test('a new branch: its commits on no other branch', () => {
    expect(ciRange('push', { ref: 'refs/heads/holiday', before: zero, after, created: true }, everything)).toEqual({
      revisions: [after, '--not', ...otherBranches('holiday')],
    })
  })

  test('a force-push: the old tip if the clone has it, else the commits on no other branch', () => {
    expect(ciRange('push', { ref: 'refs/heads/holiday', before, after, forced: true }, everything)).toEqual({
      revisions: [after, '--not', before, ...otherBranches('holiday')],
    })
    expect(ciRange('push', { ref: 'refs/heads/holiday', before, after, forced: true }, (sha) => sha !== before)).toEqual({
      revisions: [after, '--not', ...otherBranches('holiday')],
      note: `The branch's old tip ${before} is not in the clone (a force-push?): checking its commits that are on no other branch.`,
    })
  })

  test('a push that deletes a branch brings nothing', () => {
    expect(ciRange('push', { ref: 'refs/heads/holiday', before, after: zero, deleted: true }, everything)).toEqual({ nothing: 'The push deleted a branch.' })
  })

  test("a pull request: the head's commits on no branch of the repository (a fork's)", () => {
    // A branch of the repository had its commits checked when it was pushed.
    expect(ciRange('pull_request', { pull_request: { base: { sha: before }, head: { sha: after } } }, everything)).toEqual({
      revisions: [after, '--not', before, '--exclude=refs/remotes/origin/HEAD', '--glob=refs/remotes/origin/*'],
    })
  })

  test('anything else is refused', () => {
    expect(() => ciRange('workflow_dispatch', {}, everything)).toThrow('Not a push or a pull request: workflow_dispatch')
    expect(() => ciRange('push', { ref: 'refs/tags/v1.0.0', before, after }, everything)).toThrow('Not a push to a branch: refs/tags/v1.0.0')
    expect(() => ciRange('push', { ref: 'refs/heads/dev', before, after: '--all' }, everything)).toThrow('Not a commit: --all')
  })
})

// These start node and git a few dozen times: ~0.3 s a test on a quiet machine, past 5 s at a load of 50 (other projects
// on this one). 20 s, as the client's page tests (vite.config.ts).
describe('the command, in a git repository', { timeout: 20_000 }, () => {
  let repo: string
  // Only these settings: none of the machine's (signing, hooks, a template), none of a hook's this test may run in.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
  Object.assign(env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_COMMITTER_NAME: 'Tester', GIT_COMMITTER_EMAIL: 'tester@example.org' })
  const git = (...args: string[]) => {
    const run = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' })
    if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr}`)
    return run.stdout.trim()
  }
  const commit = (text: string, author = 'Tester') => {
    git('-c', `user.name=${author}`, '-c', 'user.email=tester@example.org', 'commit', '--quiet', '--allow-empty', '--no-verify', '-m', text)
    return git('rev-parse', 'HEAD')
  }
  const check = (args: string[], extraEnv: Record<string, string> = {}) =>
    spawnSync(process.execPath, [script, ...args], { cwd: repo, env: { ...env, ...extraEnv }, encoding: 'utf8' })
  const good = (subject: string) => `${subject}\n\n${body}`
  const tooLong = 'Fold the fix into the commit it fixes, so that the history tells one story'

  beforeEach(() => {
    repo = mkdtempSync(path.join(tmpdir(), 'check-commits-'))
    git('init', '--quiet', '--initial-branch=dev')
  })
  afterEach(() => rmSync(repo, { recursive: true, force: true }))

  test('lists each problem under its commit, skips commits by bots, and exits with 1', () => {
    const base = commit(good('Start'))
    const bad = commit(`${tooLong}\n\n${body}`)
    commit('Bump the npm-minor-patch group across 1 directory with 3 updates and a very long subject', 'dependabot[bot]')
    commit(good('Add the holiday plan'))

    const failing = check([`${base}..HEAD`])
    expect(failing.status).toBe(1)
    expect(failing.stdout).toBe(
      `${bad.slice(0, 7)} ${tooLong}\n` +
        '  - the subject is 74 characters long (at most 72)\n' +
        '1 of 2 commits breaks the rules for commit messages (CLAUDE.md, "Commits"); 1 by a bot not checked.\n',
    )

    const passing = check(['HEAD~1..HEAD'])
    expect(passing.status).toBe(0)
    expect(passing.stdout).toBe('1 commit follows the rules for commit messages.\n')
    expect(check(['HEAD..HEAD']).stdout).toBe('No commits to check.\n')
    expect(check([`${bad}..HEAD~1`]).stdout).toBe('No commits to check; 1 by a bot not checked.\n')
  })

  test('the default range is what is not on origin/dev yet', () => {
    commit(good('Start'))
    git('update-ref', 'refs/remotes/origin/dev', 'HEAD')
    const bad = commit(`${tooLong}\n\n${body}`)
    const run = check([])
    expect(run.status).toBe(1)
    expect(run.stdout).toContain(`${bad.slice(0, 7)} ${tooLong}\n`)
    expect(run.stdout).toContain('1 of 1 commit breaks the rules')
  })

  test('a range git does not know is a usage error', () => {
    commit(good('Start'))
    const run = check(['nothing-like-this..HEAD'])
    expect(run.status).toBe(2)
    expect(run.stderr).toContain('nothing-like-this')
  })

  describe('in CI', () => {
    const ci = (event: object, eventName = 'push') => {
      const eventFile = path.join(repo, '.git', 'event.json')
      writeFileSync(eventFile, JSON.stringify(event))
      return check(['--ci'], { GITHUB_EVENT_NAME: eventName, GITHUB_EVENT_PATH: eventFile })
    }
    const zero = '0'.repeat(40)
    // dev as the remote has it: an old commit that breaks the rules (from before the check), and master behind it.
    let start: string, old: string
    beforeEach(() => {
      start = commit(good('Start'))
      git('update-ref', 'refs/remotes/origin/master', 'HEAD')
      old = commit(`${tooLong}\n\n${body}`)
      git('update-ref', 'refs/remotes/origin/dev', 'HEAD')
      git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/master')
    })

    test('a new branch: only its own commits', () => {
      git('switch', '--quiet', '--create', 'holiday')
      const tip = commit(good('Add the holiday plan'))
      git('update-ref', 'refs/remotes/origin/holiday', 'HEAD')
      const run = ci({ ref: 'refs/heads/holiday', before: zero, after: tip, created: true })
      expect(run.stdout).toBe('1 commit follows the rules for commit messages.\n')
      expect(run.status).toBe(0)
    })

    test('several commits pushed to dev: all of them, and nothing older', () => {
      const first = commit(`${tooLong}, once more\n\n${body}`)
      const tip = commit(good('Add the holiday plan'))
      git('update-ref', 'refs/remotes/origin/dev', 'HEAD')
      const run = ci({ ref: 'refs/heads/dev', before: old, after: tip })
      expect(run.stdout).toBe(
        `${first.slice(0, 7)} ${tooLong}, once more\n` +
          '  - the subject is 85 characters long (at most 72)\n' +
          '1 of 2 commits breaks the rules for commit messages (CLAUDE.md, "Commits").\n',
      )
      expect(run.status).toBe(1)
    })

    test('a release: master moves to a commit of dev, which brings nothing new', () => {
      git('update-ref', 'refs/remotes/origin/master', old)
      const run = ci({ ref: 'refs/heads/master', before: start, after: old })
      expect(run.stdout).toBe('No commits to check.\n')
      expect(run.status).toBe(0)
    })

    test("a force-push whose old tip the clone doesn't have: the commits on no other branch", () => {
      git('switch', '--quiet', '--create', 'holiday')
      const rewritten = commit(`Add the holiday plan.\n\n${body}`)
      git('update-ref', 'refs/remotes/origin/holiday', 'HEAD')
      const gone = 'c'.repeat(40)
      const run = ci({ ref: 'refs/heads/holiday', before: gone, after: rewritten, forced: true })
      expect(run.stdout).toBe(
        `The branch's old tip ${gone} is not in the clone (a force-push?): checking its commits that are on no other branch.\n` +
          `${rewritten.slice(0, 7)} Add the holiday plan.\n` +
          '  - the subject ends with a period\n' +
          '1 of 1 commit breaks the rules for commit messages (CLAUDE.md, "Commits").\n',
      )
      expect(run.status).toBe(1)
    })

    test('a shallow clone is refused: it would hide the commits the push brings', () => {
      const shallow = `${repo}-shallow`
      spawnSync('git', ['clone', '--quiet', '--depth=1', `file://${repo}`, shallow], { env })
      try {
        const eventFile = path.join(shallow, '.git', 'event.json')
        writeFileSync(eventFile, JSON.stringify({ ref: 'refs/heads/dev', before: start, after: old }))
        const run = spawnSync(process.execPath, [script, '--ci'], {
          cwd: shallow,
          env: { ...env, GITHUB_EVENT_NAME: 'push', GITHUB_EVENT_PATH: eventFile },
          encoding: 'utf8',
        })
        expect(run.stderr).toBe('--ci needs the whole history: check out with fetch-depth: 0\n')
        expect(run.status).toBe(2)
      } finally {
        rmSync(shallow, { recursive: true, force: true })
      }
    })

    test('a commit pushed straight to master is checked, though origin/HEAD points at master', () => {
      git('switch', '--quiet', '--create', 'master', start)
      const hotfix = commit(`Fix the release.\n\n${body}`)
      git('update-ref', 'refs/remotes/origin/master', hotfix)
      const run = ci({ ref: 'refs/heads/master', before: start, after: hotfix })
      expect(run.stdout).toBe(
        `${hotfix.slice(0, 7)} Fix the release.\n` +
          '  - the subject ends with a period\n' +
          '1 of 1 commit breaks the rules for commit messages (CLAUDE.md, "Commits").\n',
      )
      expect(run.status).toBe(1)
    })

    test("a fork's pull request: its commits, on no branch of the repository, are checked", () => {
      // actions/checkout keeps the merge it tests under refs/remotes/pull/, whose second parent is the fork's head.
      git('switch', '--quiet', '--detach', old)
      const forked = commit(`Add the holiday plan.\n\n${body}`)
      git('update-ref', 'refs/remotes/pull/7/merge', forked)
      git('switch', '--quiet', 'dev')
      const run = ci({ pull_request: { base: { sha: old }, head: { sha: forked } } }, 'pull_request')
      expect(run.stdout).toBe(
        `${forked.slice(0, 7)} Add the holiday plan.\n` +
          '  - the subject ends with a period\n' +
          '1 of 1 commit breaks the rules for commit messages (CLAUDE.md, "Commits").\n',
      )
      expect(run.status).toBe(1)
    })

    test('a pull request from a branch of the repository: checked when it was pushed', () => {
      git('switch', '--quiet', '--create', 'holiday')
      const tip = commit(`Add the holiday plan.\n\n${body}`)
      git('update-ref', 'refs/remotes/origin/holiday', 'HEAD')
      const run = ci({ pull_request: { base: { sha: old }, head: { sha: tip } } }, 'pull_request')
      expect(run.stdout).toBe('No commits to check.\n')
      expect(run.status).toBe(0)
    })
  })

  test('the commit-msg hook refuses a message that breaks the rules and lets a good one and a fixup! through', () => {
    git('config', 'core.hooksPath', hooks)
    const commitWithHook = (text: string) =>
      spawnSync('git', ['-c', 'user.name=Tester', '-c', 'user.email=tester@example.org', 'commit', '--allow-empty', '-m', text], {
        cwd: repo,
        env,
        encoding: 'utf8',
      })

    const refused = commitWithHook(`Add the holiday plan.\n\n${body}`)
    expect(refused.status).toBe(1)
    expect(refused.stderr).toContain('The commit message breaks the rules (CLAUDE.md, "Commits"):\n  - the subject ends with a period\n')
    expect(() => git('rev-parse', '--verify', '--quiet', 'HEAD')).toThrow()

    expect(commitWithHook(good('Add the holiday plan')).status).toBe(0)
    expect(commitWithHook(`fixup! Add the holiday plan`).status).toBe(0)
    expect(git('log', '--format=%s')).toBe('fixup! Add the holiday plan\nAdd the holiday plan')
  })

  test("the hook drops git's comments by the comment character the repository sets", () => {
    git('config', 'core.hooksPath', hooks)
    git('config', 'core.commentChar', ';')
    // An editor that writes the message above git's hint, with a comment line of its own past 100 characters.
    const editor = path.join(repo, '.git', 'editor.sh')
    writeFileSync(
      editor,
      `#!/bin/sh\n{ printf '%s\\n\\n%s\\n; %s\\n' 'Add the holiday plan' '${body}' '${'x'.repeat(120)}'; cat "$1"; } > "$1.new" && mv "$1.new" "$1"\n`,
      {
        mode: 0o755,
      },
    )
    const made = spawnSync('git', ['-c', 'user.name=Tester', '-c', 'user.email=tester@example.org', 'commit', '--allow-empty'], {
      cwd: repo,
      env: { ...env, GIT_EDITOR: editor },
      encoding: 'utf8',
    })
    expect(made.stderr).toBe('')
    expect(made.status).toBe(0)
    expect(git('log', '--format=%B')).toBe(`Add the holiday plan\n\n${body}`)
  })
})
