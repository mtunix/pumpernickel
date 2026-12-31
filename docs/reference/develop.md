# Develop

```sh
npm install
npm run check          # everything CI's job check runs, before a commit (below)
npm test               # all tests
npm run test:related   # the tests that reach the files named, or the files changed since dev
npm run e2e            # the end-to-end happy paths (Playwright; once: npx playwright install chromium)
npm run typecheck
npm run lint           # ESLint (eslint.config.js)
npm run format:check   # Prettier (prettier.config.js); npm run format rewrites
npm run licenses:check # the licences of the npm packages the app ships
npm run migrations -- check  # the migrations match the entities (SQLite and PostgreSQL)
npm run commits:check  # the messages of the commits not on origin/dev yet (CLAUDE.md, "Commits")
npm run hooks:install  # once per clone: check each commit's message as it is made
npm run dev:server     # API on :3000 (DB in data/training.db)
npm run dev:client     # UI on :5173, proxies /api to :3000
npm run dev:standalone # the app without a server on :5174 (standalone.md; also build:, preview: and e2e:standalone)
npm run screenshots    # the README's screenshots (docs/screenshots/), from made-up data
npm run red-check      # the new and changed tests fail on the code of before the change
node scripts/dev-instance.ts --seed  # a throwaway instance with made-up data, to look at (below)
```

The server's tests run on SQLite. To run them on PostgreSQL too: `TEST_DATABASE_URL=pglite npx vitest run --project
server` (PostgreSQL in the test process, nothing to install), or a `postgres://` URL of a throwaway database.

`npm run test:related -- <file>…` (`scripts/test-related.ts`) runs the tests that reach the files named: the test
files among them and those that import one of them, directly or through others (`vitest related --run`). With no
files, it does so for the files changed since `dev` (`origin/dev` where there is no `dev`), committed or not, new ones
too (`vitest run --changed dev`). A change to `package.json`, the config or a migration, which the ORM loads by its
path where vitest can't follow it (`forceRerunTriggers` in `vite.config.ts`), runs every test; so does one to a setup
file. It is for the inner loop; before a commit the whole suite runs (CLAUDE.md, "Tests: red before green").

**Check** (`scripts/check.ts`; `npm run check`): the type check, ESLint, Prettier's check, the licences and
the migrations side by side, then all tests, as they use every core, with the exercise figures beside them all. It prints a line per step as
it ends, then the output of the steps that failed only, and exits with 1 if any did. Its steps are those of CI's job
`check` (`scripts/check.test.ts` compares them).

**Package installs** (`.npmrc`): npm picks no version that has been out for less than 14 days (`min-release-age`; most
hijacked releases are taken down within days), none from a git repository, and stops at a package with an install script
that `allowScripts` in `package.json` neither allows nor denies. `fsevents`, for macOS only, is denied. `npm ci` takes
what `package-lock.json` names, however new; `npm install` keeps to it too. For a security fix younger than that:
`npm install <package>@<version> --min-release-age=0`. Dependabot waits as long (`cooldown`), but for security updates.

**Lint rules of our own** (`eslint.config.js`): no cast through unknown (`x as unknown as T`) but in test code, and in
the files `eslint-exemptions.ts` lists with how many each has, a list that only shrinks (`scripts/lint-rules.test.ts`
compares it with the code); and no `waitForTimeout` in the end-to-end tests.

Two TypeScripts are installed. `tsc` (the type check) is TypeScript 7, the native compiler, as `@typescript/native` in
`package.json`. The `typescript` package is TypeScript 6 (`@typescript/typescript6`, which has only a `tsc6`): it is
there for typescript-eslint, which parses with TypeScript's JavaScript API, and 7.0 has none. So ESLint uses only
rules that need no type information (with them a run took over a minute). Prettier's settings are in
`prettier.config.js`; it leaves the Markdown files as they are written. The commit that formatted everything is in
`.git-blame-ignore-revs`: `git config blame.ignoreRevsFile .git-blame-ignore-revs` makes `git blame` skip it.

**Red check** (`scripts/red-check.ts`; `npm run red-check -- [--base <ref> | --base-exact <ref>] [--allow-green <name>]…
[test files…]`): proves that the new and changed tests fail without the change, as CLAUDE.md's first rule asks. The base
is where HEAD left `--base <ref>` (`git merge-base HEAD <ref>`: `--base dev` checks a branch's own changes, also after
`dev` moved on), or the commit `--base-exact <ref>` names, as it is. Without either: `HEAD` while the working tree has
changes not committed to tracked files, or untracked test files or helpers (checking what is about to be committed; any
other untracked file counts for nothing), else `HEAD~1` (the last commit). It takes the test files (`*.test.ts`,
`*.test.tsx`, not `e2e/` or `standalone/e2e/`) added or changed between the base and the working tree, untracked ones too, or the files given
(in the repository); a renamed one (`git mv`, as `git diff -M` finds it) is compared with its old name. In a temporary
git worktree of the base (`pumpernickel-red-check-*` in the temporary folder, locked with the reason `red-check pid
<pid> start <start>`, its start in clock ticks after boot from `/proc/<pid>/stat`), with the checkout's `node_modules`
linked in, it puts those test files and the test helpers changed or added since the base (what `scripts/is-test-code.ts`
calls test code, and `fixtures/` folders) as they are now, and runs vitest there on them: by the base's
`vite.config.ts`, so its global setup takes the test lock as every run does (a base from before the lock, 48bb222, is
refused), with the reporter of `scripts/red-check-reporter.ts` (vitest's JSON report leaves out how the source marks a
test and the errors of the describes' hooks). The worktree is removed afterwards, also on a failure or when the check is
stopped (Ctrl+C, SIGTERM); one a killed check left (its pid gone, or taken by a process of another start; without a
start in the reason, by one that doesn't name red-check) is removed at the next check's start, after stopping a vitest
still running its tests there (on Linux: a process whose program is that worktree's `vitest.mjs`). Each new or changed
test is then:

- **red**: it failed on the old code, as it should; shown with its failure's message (its lines before the stack,
  joined, and cut at 200 characters) and the line of the test file it failed at. A test skipped there because a hook
  around it threw (a describe's or the file's `beforeAll`) is red too, for the hook's reason.
- **red-import**: it, or its whole file, failed because a module, or a function, class or component of one, isn't there
  in the old code (vitest's `Cannot find module`, `… is not a function` or `… is not a constructor` on an import,
  React's `Element type is invalid`). Allowed (a new module's tests fail so), but listed apart, for a human to check
  that it fails for the reason the change gives. A missing export read as a value fails as red.
- **red-helper**: it failed, and the first frame of the failure in the repository is in a test helper copied in as it is
  now: maybe for the helper's sake, not the change's. Allowed, listed apart, like red-import. (Copying the changed
  helpers, not only the new ones, is what lets a test use a helper's new function.)
- **timeout**: it, or a hook around it, timed out there, which says nothing either way (a machine under load); never
  red. So is a later failure in its file, changed or not: the work of the test that timed out may still run (a PGlite
  test goes on writing) and spoil it. A test that times out on the old code for a real reason (it waits for what isn't
  there) can't pass the check: make it fail faster.
- **green**: it passed on the old code, so it proves nothing about the change. The check fails unless the test is
  allowed by the name it prints (`describe > test`): `--allow-green '<name>'`, for a test that only pins what the old
  code did already (a refactor). A `test.fails` is judged by what vitest reports: passed (its body failed) is green.
- **skipped**: the source skips it (`skip`, `todo`, `skipIf`), or it skips itself (`ctx.skip()`: skipped though the
  source runs it, with no hook or file error); not judged.
- **unexplained**: never finished there, though the source runs it, and no hook or file error says why.

A test is new or changed when a line between its name and its closing parenthesis was added, changed or deleted: vitest
locates each test (`--includeTaskLocation`), and TypeScript's parser reads its call. The tests of a table (`test.each`,
`test.for`, and those in a `describe.each` or `describe.for`) share their location; when a table's rows are an array
literal, written there or in a declaration it names (in the file or a describe), the n-th test there is the n-th row
(inside a table of tables, counted out from the innermost), and only a row that changed makes its test changed; a change
to the test's name or function makes all of them. The rows of any other table (a call, a spread, a template) can't be
told apart: when it changes, all its tests count, and the check says so; nor can rows written on one line, when that
line changes (all of them count, said). A change elsewhere in the file (an import, a helper, a hook) makes no test
changed; the check counts those lines (blank ones and comments aside; not in a file that failed as a whole, whose tests
vitest never located): `3 changed lines touch no test (a helper, a constant, a hook, an import?)`. An unchanged test in
a changed file runs too and is counted (`3 unchanged tests, not judged: 1 red, 2 green`), never judged: whatever it does
on the old code, it was not written for this change. So one that fails there and passes now, made to pass by the change,
neither proves the change nor fails the check.

Exit 1 when a new or changed test passes on the old code but those allowed; else 2 when one could not be judged (a
timeout: run it again; unexplained; or a test file the old config does not take, so vitest ran nothing of it there) or
the check could not run (its arguments, the base, no `node_modules`, a report vitest could not write whole: a full
disk?); 130 when stopped; else 0. The old code runs with today's `node_modules`; a base with other migrations makes the
PGlite tests' saved copy (`server/testing/test-pglite.ts`) again, once.

**Screenshots** (`scripts/screenshots.ts`; `npm run screenshots` builds the app first): the README's nine pictures of
the app (`docs/screenshots/*.png`). It starts a throwaway instance as below, on port 3931 with the `dist/` it built,
and seeds it (`scripts/demo-data.ts`): it signs in as the made-up admin and walks the setup (the Full body starter
plan), then adds six weeks of made-up data through the API (weigh-ins, the plan's sets with a step up each week, four
weeks of meals from foods of its own, creatine and vitamin D), the same numbers every run. It photographs Today, the
meals, a training day, History's nutrition, weight and muscle groups and the info of three library exercises (their
figures standing, as with less motion) in a phone-sized Chromium (Pixel 7, twice the pixels, en-GB, the service worker
blocked). Never with anyone's real data. Run on the same day, it writes the same
files byte for byte.

**A throwaway instance** (`scripts/dev-instance.ts`, `scripts/shot.ts`; for agents, the `run-app` skill in
`.claude/skills/run-app/SKILL.md`): to look at the app as it is. `node scripts/dev-instance.ts [--port N] [--seed]
[--no-build] [--keep]` makes a fresh data folder in the system's temporary folder (`pumpernickel-instance-…`), builds
the app into it (`npm run build -- --outDir <folder>/client`; with `--no-build` it serves the checkout's `dist/`,
which `npm run build` replaces, also while it is served) and runs it with `server/main.ts` on 127.0.0.1 only, on a
free port (or N; one in use is refused): one from 20000 to 32767, below those the system hands out by itself, so no
other program's connection takes it before the server listens. Several run side by side, also from one checkout. Of
the shell's environment the server gets only `PATH` and `HOME` (no `DATABASE_URL`, no `AUTH`: never real data), and
`LISTEN_ADDRESS=127.0.0.1`, `DB_PATH` in the folder, `CLIENT_DIR` (its build), `PORT`,
`PUBLIC_URL=http://localhost:<port>`, `TZ=Europe/Berlin`, `FOOD_IMPORT=off`, `RATE_LIMIT=off`, and the made-up admin
as `ADMIN_USERNAME` and `ADMIN_PASSWORD`. Its output goes to `server.log` in the folder, its errors to stderr too.
`--seed` adds the screenshots' made-up data (above) in a headless Chromium. Once `/api/health` answers (each try 2 s
at most, 120 s in all) it prints `Ready: <url>`, the admin's username and password, a one-time sign-in link
(`login-link`, see Accounts and sign-in), the folder, a `shot.ts` command writing into the system's temporary folder,
and both pids, and runs until stopped (SIGTERM, SIGINT, SIGHUP): the server shuts down and the folder goes, unless
`--keep`. Every other end prints `Failed: <why>` first and exits 1 (2 for usage): a port in use, the build failing,
the server ending or staying silent before it is ready (an answer once it has ended is another server's), being
stopped before it is ready (the build's process group, the server and the folder go with it), or the server ending by
itself later. The server ends with the script however the script ends, also killed with SIGKILL: its stdin is a pipe
from the script, and `scripts/instance-guard.ts`, preloaded into it (`node --import`), stops it with SIGTERM (exit 1
after 10 s) when the system closes that pipe. The folder records the pids of the script, the server and the build's
process group while it builds, each with its start time (`/proc/<pid>/stat`), and `--keep` (`instance.json`); a start
removes the folders of instances whose script, server and build have all ended (a zombie, or a pid now another
process's, started at another time, counts as ended), unless kept, and leaves those without a record it can read. The
pids are this pid namespace's: an instance in a sandbox with its own, sharing the temporary folder, needs a `TMPDIR`
of its own. A build runs on when the script is killed with SIGKILL, to its end. `node scripts/shot.ts <url> <out.png>
[--full-page] [--signed-out]` signs in as the made-up admin (not with `--signed-out`), opens the page in the same
phone-sized Chromium with the service worker allowed (blocked, the app's registration logs a warning), waits until the
network is quiet, writes the screen (or the whole page) and prints the address the page ended up at, then each console
message, uncaught error and failed request, also when the page or the screenshot fails; exit 1 when it can't sign in
or the page doesn't load, 2 for usage. Tests: `scripts/dev-instance.test.ts` (the options, the ports, the start and
stop against fake servers and builds: the environment, the build's folder, the folder removed, kept or swept (records
gone, kept, running, reused pids, old or unreadable), a server that ends first, never answers or ignores SIGTERM, a
port in use; in processes of their own, the server ending with a script killed with SIGKILL, the build outliving one
killed while building, one that throws or exits, and the script's `Ready`, `Failed` and stop) and
`scripts/shot.test.ts` (its options, and what it prints with a fake page).

**End-to-end tests** (`e2e/`, `playwright.config.ts`, Playwright; `npm run e2e`): what a person does with the app, happy
paths only, in Chromium with a phone's screen (Pixel 7; `E2E_BROWSER=firefox` or `webkit` for that one instead, once
`npx playwright install` has it), against the built app (`npm run e2e` builds it first) served by
`server/main.ts` as in production. They check how the pieces join: the bundle and its lazy chunks, the service worker,
IndexedDB, the cookies and CSRF rules, the router; every rule and error is tested closer to the code (CLAUDE.md,
"Tests"). `e2e/server.ts` starts the server on a temporary data folder of its own (deleted when the run ends; none of
the shell's settings get in), on port 3917 (`E2E_PORT`), with `PUBLIC_URL=http://localhost:<port>` (passkeys work
there), `FOOD_IMPORT=off` (no food data: own foods and quick add need none), `RATE_LIMIT=5` (every journey is the same
person's) and a `TZ` where the run starts about noon (`Etc/GMT-N` is UTC+N; `E2E_TZ` for another), the browser's
too, so "today" stays one day for the whole run. One instance for the whole run, the journeys one after another
(`workers: 1`): first `first-run.spec.ts` (the setup link from the server's log, the admin's account, the setup with
profile and starter plan), which saves the signed-in browser; then the others with it, in file order, each apart from
the others (on days or in places they leave alone): `accounts` (signing out and in, an invite, the switcher, a passkey
with Chromium's virtual authenticator, so in Chromium only; on devices of their own), `body`, `diary`, `export`, `offline`
(`context.setOffline`, the queue and the sync), `plan`, `settings` (German and imperial, then back), `supplements` and
`training` (last in it a skill, as that changes the plan). Locators are what a person sees (roles, labels, the English texts); waits are on what the page shows or on
the server's answer, never a fixed time. Not covered: the camera (barcode scanning) and the food import (1.5 GB). CI
runs them too, in each of the three browsers, as the jobs `e2e` (`.github/workflows/ci.yml`; on a failure the report with
each failed test's trace is kept as the artifact `playwright-report-<browser>`). The app without a server has journeys of its own, which CI runs as the jobs
`e2e without a server` in Chromium (at the root of an address and in a folder), Firefox, WebKit, Firefox with a tab in the
background, and Firefox and Chrome on Android ([Without a server](standalone.md), "Commands and tests"), each on a machine of
its own; Safari on an iPhone is the workflow `iphone.yml`, on `dev` and `master`, as the images wait for `ci.yml` and a macOS
machine takes long to come;
one that fails is tried once more and listed as flaky if it passes then, with the trace of the first try as an artifact.
CI installs the browsers with `scripts/install-browser.sh`: Azure's Ubuntu mirror, which GitHub's runners use, is at times too slow
for the job's 20 minutes, so the system packages have 3 minutes a try, and from the second on they come from the other mirrors.

**Licence check** (`scripts/check-licenses.ts`): reads only `package-lock.json` (no `node_modules` needed) and checks
every package not marked `dev`, which is what ships (the server's dependencies and the client's, bundled by Vite; all
of them are in `dependencies`). Each `license` is an SPDX expression: `OR` passes if one choice is allowed, `AND` if
all are, `WITH` an exception counts as the licence it is attached to (an exception only adds permissions), and the
old `+` means that version or later. A missing or unreadable licence fails. The allow-list holds the licences that
can be passed on under AGPL-3.0-or-later (permissive ones, MPL-2.0, LGPL-2.1-or-later, LGPL-3.0-only/-or-later, GPL-3.0-only/-or-later,
AGPL-3.0, OFL-1.1 for fonts; the full list is in the script). It prints `name@version: licence` per failing package
and a count, and exits with 1 if any fails.

**Commit messages** (`scripts/check-commits.ts`; `npm run commits:check [-- <revision>…]`): the rules of CLAUDE.md,
"Commits", on the commits `git log` lists for the revisions given, by default `origin/dev..HEAD` (what is not pushed
yet). The subject has at most 72 characters (characters as composed, not bytes) and no period at its end; a blank line
and a body follow it; a body line has at most 100 characters, but for a line that is one URL (alone, after a list's
`- ` or a reference's `[1]: `), code indented by 4 spaces or a tab, and the lines of a fenced block (three backticks or
`~~~`; a fence that never closes makes no block); no line, in a block or not, credits a tool or a co-author (a
`Co-authored-by`, `Assisted-by` or `Generated-by` trailer, or a footer that is only "Generated with" and a link, as
Claude Code's). Merge commits keep the same rules. A `fixup!`, `squash!` or `amend!` commit fails: it is folded into
its commit before the push (CLAUDE.md, "Commits"). Commits by bots (an author ending in `[bot]`, as dependabot's) are
not checked: their messages are the tool's. It prints each failing commit's short hash and subject with its problems
under it, then a count, and exits with 1 if a commit breaks a rule (2 on a usage or git error).

CI checks the commits each push and pull request brings, in a workflow of its own, Commits
(`.github/workflows/commits.yml`, `npm run commits:check -- --ci`, on a clone with every branch's whole history: a
shallow one is refused). Each commit is checked once, when it first reaches the repository: on a push, the new tip's
commits that are neither in the old tip nor on another branch (a new branch has no old tip; after a force-push the
clone may not have it, and then it is the commits on no other branch); on a pull request, the head's commits that are
neither in the base nor on a branch of the repository, so a fork's. `origin/HEAD` counts as no branch. A commit
already on another branch was checked there, so a release (`master` moving to a commit of `dev`) checks nothing; one
that broke a rule stays as it is, as pushed history is never rewritten, and fails no later run. The commits from before
the check are all on `dev`, so no range reaches them. Two gaps: a commit that is on a second branch by the time a run
fetches (pushed to two branches at once, or to another soon after) is found there and checked by no run; and a push
with `[skip ci]` (or `[ci skip]`, `[no ci]`, `[skip actions]`, `[actions skip]`) in a message starts no workflow, and
the next push's range starts at its tip, so its commits are never checked. It is not a job of CI because CI cancels
its run when the branch is pushed again, and the next run starts from that push's old tip, so the cancelled push's
commits would go unchecked; this workflow cancels nothing. And a message can't be mended once pushed, so it holds back
no image (the Image workflow follows CI).

**The commit-msg hook** (`.githooks/commit-msg`): the same check on the message of the commit being made, as git will
keep it, refusing the commit if it breaks a rule. When an editor wrote the message, git drops what is below the
scissors line and the comment lines; the hook can't ask git which it was, so it goes by what git writes for an editor:
the scissors line, or its hint, which names the comment character in quotes in every language ("Lines starting with
'#' will be ignored"). A message given with `-m` or `-F` keeps its lines that start with `#` (an issue number), as git
does. The comment character is the repository's (`core.commentString`, `core.commentChar`; `#` for `auto`). A
`fixup!` or `squash!` commit goes through, as `git rebase --autosquash` folds it in; an `amend!` commit's new message
is checked. `git rebase --autosquash` runs no commit-msg hook, so the messages it puts together are checked by
`npm run commits:check` only. The hook is off until `npm run hooks:install` (`git config core.hooksPath .githooks`:
for the clone and its worktrees, each of which runs its own `.githooks`; the hooks in `.git/hooks` no longer run),
never on by itself.

**Deploy** (`scripts/deploy.ts`): `node scripts/deploy.ts <commit> [--yes]` deploys the image of a commit on `dev`
(`sha-<commit>`, the first 7 hex digits; Version and releases) to a host that runs the app with Docker Compose and
pins that tag in its `docker-compose.override.yml`. It runs each command on the host over ssh (`BatchMode`: a key
signs in, never a password), prints it before it runs it, and stops at the first that fails. Its settings are
environment variables, so no host is named in the repository: `DEPLOY_SSH` (the ssh destination), `DEPLOY_STACK` (the
folder with the compose files), `DEPLOY_DATA` (the host's folder the service has at `/data`), `DEPLOY_SERVICE`
(`pumpernickel`), `DEPLOY_IMAGE` (`ghcr.io/mtunix/pumpernickel`), `DEPLOY_SUDO` (`1`: docker through `sudo -n`, which
must not ask for a password; `0`: without) and `DEPLOY_HEALTH_TIMEOUT` (seconds, 300). The steps:

1. the pin: exactly one `image:` line of the override names the image, as `image: <image>:sha-<7 hex digits>` (a
   comment after it may stay); none, several, a tag, a digest or quotes are refused, and so is the commit already
   pinned;
2. `docker pull` of the new image (so it is there);
3. a backup by the running server: `server/cli.ts backup /data/training.db.bak-<label>`, where the label is
   `deploy-<commit>-<the start in UTC>` (e.g. `deploy-abc1234-20261223T150405Z`), so a run never overwrites an
   earlier one's backups;
4. `migrate-dry-run` of that backup in a container of the new image, without a network, with `DB_PATH` leading
   nowhere and `DATABASE_URL` empty (so nothing in it opens the live database unless given it) and `/tmp` in memory,
   at most 512 MB (Database); it stops unless the exit code is 0. An image without the command (older than the
   script) is refused: the script deploys only images that have it. Its report says whether migrations will run: only
   `- no migration to apply: the file is up to date` means none, anything else counts as migrations;
5. a question before the override is touched (`Restart <service> on sha-<commit> (it runs sha-<old> now)? [y/N]`),
   unless `--yes`; without a terminal to ask on, `--yes` is needed;
6. the override, unchanged since step 1, kept as `docker-compose.override.yml.bak-<label>`; its pin changed and
   nothing else (written whole next to it, then moved into place) and read back. A comment after the pin is kept as
   it was, which the script says (it may tell of the old pin);
7. `docker compose pull -q <service>`;
8. a second backup by the running server, `/data/training.db.bak-<label>-restart`, just before
   `docker compose up -d <service>`: the database to go back to, and the rows step 11 compares;
9. the service's container healthy (Docker's healthcheck, a look every 5 s, up to the timeout), on the new image;
   one that exited, restarted or is unhealthy stops it at once (`docker compose ps -a`), and so do two containers;
10. `/api/health`, asked inside the container (within 10 s), answers `ok` and a version that ends in `+<commit>`;
11. `row-counts` of the backup at the restart and of the database, both by the new server (the old image may have no
    `row-counts`): no table may have fewer rows now, but those the server prunes at its start (`sessions`,
    `devices`, `invites`, `known_devices`, `api_tokens`, `idempotency_keys`). Fewer rows elsewhere may also be what
    someone deleted meanwhile, or accounts deleted 30 days before that the server removed as it started, with all
    their data; the message says both, and how to tell the second (`docker compose logs <service> | grep 'deleted
    account'`).

A command on the host that runs longer than 10 minutes is stopped (ssh; on the host it may go on), and stops the
deploy. A stop before step 6 leaves the host as it was, but for the backup. From step 6 on, the script prints how to
go back, and never runs it itself: at once, again when it stops, and at the end. Until `up -d` (step 8) that is the
override's backup put back, then `up -d`: the old version still runs on its database. From `up -d` on it says which
case applies. Without migrations the same command goes back, the database staying as it is. With migrations the new
version migrates the database as it starts, and the old one may not work with it: the way back stops the service,
puts the backup at the restart in place of `training.db` (its `-wal` and `-shm` removed), puts the override's backup
back and runs `up -d`, and everything written since the restart is lost; it is printed just before `up -d` too. At the
end of a deploy that migrated, it is headed: only right after the deploy, before anything is written; later, fix
forward instead. `DEPLOY_DATA` may not be `/`.
Each run leaves its three backups (two of the database in `DEPLOY_DATA`, the override's in `DEPLOY_STACK`) until they
are removed (docs/self-hosting.md, "To update"). The override's content is never printed (it may hold secrets). Exit
codes: 0 deployed, 1 stopped, 2 the usage or a setting. It works for SQLite only (the backups and the counts). Its
tests run it against a fake host (`scripts/deploy.test.ts`).

**Version and releases**: `version` in `package.json` is the release version. A release image is built with
`--build-arg APP_VERSION=...` (by CI: e.g. `0.1.0` for the release `v0.1.0`, `0.1.0-edge+<commit>` for `dev`),
which the server reports in `GET /api/health` and More → About shows; any other build or `npm start` reports
`<version>-dev`. Work happens on `dev`; `master` only moves, by fast-forward, to a commit of `dev` that bumps
`version` and passed CI. The Image workflow (`.github/workflows/image.yml`) runs when CI has passed on a push to `dev`
or `master`, on that commit: for `dev` it pushes `edge` and `sha-<commit>`; for `master` it runs the Dockerfile's test
stage on each platform, pushes `X.Y.Z`, `X.Y`, `X` and `latest`, then tags the commit `vX.Y.Z` and creates the
GitHub Release. A `master` whose `vX.Y.Z` is on another commit, or that is older than the newest release, fails and
publishes nothing. After the release it calls the Site workflow, which publishes the release's app without a server where the
repository variable `SITE_URL` says ([Without a server](standalone.md), "Publishing"); unset, there is no such site.
