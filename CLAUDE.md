# Pumpernickel

The spec is `docs/reference/` (its index: `docs/reference.md`): code that disagrees with it is a bug, or the spec changes in the same commit.

## Commits

The subject is one line of at most 72 characters, in the imperative, saying what changed ("Serve hashed assets as
immutable"). Then a blank line and a body, wrapped at 100: why, how, the numbers measured, the files that matter.
`git log --oneline`, GitHub and the release notes show only the subject.

No period ends the subject, and no line credits a tool or a co-author (`Co-authored-by:`, "Generated with …").
`npm run commits:check` checks the commits not on `origin/dev` yet; CI checks each push's, and after
`npm run hooks:install` git checks each commit as it is made.

A pushed commit never moves (the restructure's hashes are in `.git-blame-ignore-revs`): rebase, amend or squash only
commits that `git log origin/dev..HEAD` lists and `git branch -r --contains <hash>` finds on no branch. To fold a fix
into one (git 2.44 or later; an older git ignores `--autosquash` without `-i`):

1. `git commit --fixup=<hash>`. To change its message too: write a file with `amend! <its subject>`, a blank line and
   the new message, then `GIT_EDITOR="cp <file>" git commit --fixup=amend:<hash>`.
2. `GIT_SEQUENCE_EDITOR=true git rebase --keep-base --autosquash origin/dev` (`--keep-base`: the branch stays on its
   base, wherever `origin/dev` moved since).
3. Check each commit on its own: `git rebase --keep-base --exec 'npm run typecheck && npm run lint' origin/dev`, and
   the affected tests. It stops at the first that fails: fix it, `git commit --amend`, `git rebase --continue` (or
   `git rebase --abort` to leave the branch as it was).
4. `npm run commits:check`: a rebase runs no hook on the messages it puts together.

To make a migration again that never ran anywhere (not pushed, not deployed): restore both
`server/migrations/{sqlite,postgres}/schema.json` as they were before the commit that added it
(`git checkout <hash>~ -- <both files>`; a later migration on top is then made again too), delete its two migration
files, change the entities, `npm run migrations -- create <name>`, read every line it wrote, then
`npm run migrations -- check`.

## Tests: red before green

Every bug fix and every new behaviour starts with a test that goes **red**:

1. Write the test for the behaviour you want.
2. Run it (`npx vitest run <file> -t '<name>'`) and see it fail, for the reason the bug or the missing behaviour gives (not a typo or a missing import).
3. Make the smallest change that turns it green; run it again.
4. Run the whole suite (`npm test`), `npm run typecheck`, `npm run lint` and `npm run format:check` before committing
   (`npm run format` fixes the formatting).

`npm run e2e` is not one of them: run it before committing only when the change could break a journey it walks (a
screen's flow, routing, sign-in, the service worker or offline, the build or the server's start). CI runs it on every
push.

While you work, `npm run test:related` runs only the tests that reach what you changed since dev (or the files named
after `--`); the whole suite still runs before a commit.

A test that was never red proves nothing. Commit the test with the fix.
Before committing a fix or a new behaviour, run `npm run red-check` (`-- --base dev` on a branch): it fails if a new or changed test passes on the old code.

Test runs on this machine take turns (`scripts/test-lock.ts`), across checkouts, worktrees and agents: a run that
finds another going prints `Waiting for the tests running in …` and starts when that one ends, so a run may take a
whole suite longer (~2 min a suite). Give the command time for that; don't start runs in parallel to go faster, and
don't set `TEST_LOCK=off` to skip the wait.

## Tests: the closest, cheapest seam

Test each behaviour once, at the closest seam that can see it, from the cheapest up:

1. **A pure function** (e.g. `shared/energy.ts`, `shared/training/rules.ts`, `client/training/progression.ts`): plain inputs, plain outputs.
2. **A module with a fake at its edge** (a fake clock, `fakeImports`, `fake-oidc.ts`, `fake-authenticator.ts`, `fake-indexeddb`).
3. **A route** through `supertest` on one app (`testApp` in `server/testing/test-databases.ts`, SQLite in memory by default): for what only the route decides (status codes, owner scoping, rate limits, auth checks).
4. **Both databases** (`testDatabases`, or `TEST_DATABASE_URL=pglite`): only where SQLite and PostgreSQL can differ (types, constraints, SQL).
5. **A client page** (Testing Library): only for what lives in the UI.
6. **End to end** (`e2e/`, Playwright, `npm run e2e`): a person's happy path through the built app in a real browser, for how the pieces join (the bundle, the service worker, IndexedDB, cookies, the router); never an error, an edge case or a rule a closer seam pins already.

A behaviour already pinned at a closer seam gets no second test at a wider one; the wider test covers how the pieces join. Expected values come from the spec or a worked example, never recomputed the way the code does.

A test's requests check their answers: `send` (`server/testing/requests.ts`) sends one as the client does and fails on
any status but 2xx or the refusal the test names; a helper of a test's own does the same.

## Where code goes

The server's features, in order: `settings` → `auth` → `food-data` → `diary` → `supplements` → `body` → `training`
→ `activities` → `energy` → `reminders` → `import-ont` → `setup` → `export`. A feature imports only those to its left,
`server/platform/` and `shared/`; the composition files (`main.ts`, `app.ts`, `features.ts`, `cli.ts`,
`db.ts`, `start.ts`, `entities.ts`) put them together. The features' code loads without Node (no `node:` import; the check says
which routes are exempt): what opens a file goes in a file of its own, handed in by a composition file.

In `server/<feature>/`:

- `entities.ts`: its tables (`defineEntity`).
- `<topic>.ts`: reads, writes and server-only logic.
- `<topic>.routes.ts`: `register<Topic>Routes(app, …)`: parsing, checks, status codes; the only feature files that
  import `express` (but `auth/` and `settings/request-locale.ts`).
- `index.ts`: what other features may use, re-exported from its own files: functions and types, and of its tables
  only the `…Tables` lists the export takes.

Reach another feature through its `index.ts` only, and ask its functions for its data: its tables are its own. When
a feature needs one to its right, its callers pass the function in, as `trainingDates` reaches the supplements
(from `features.ts`, the energy and the reminders).

A rule the client needs too (a calculation, a check of input, starter data) goes in `shared/`, which imports only
`shared/`.

The client's folders are by feature (`client/training/`, `client/diary/`, …; `app/` the frame, `common/` what several
share). Import the file itself: the client has no `index.ts` barrels, and takes server code only from `shared/`.

`standalone/` (the app without a server, docs/reference/standalone.md) runs the server's features and the client in the
browser; nothing imports it. A new route of a feature needs a request in `standalone/same.test.ts`.

`mcp/` (the MCP adapter for Claude) reaches the server through its HTTP API only: it imports `mcp/`, `shared/` and
packages, never `server/` (its tests aside). A tool wraps one route a token reaches; the route keeps the checks.

`scripts/architecture.test.ts` says when you got it wrong. A lasting exception is written into the check with its
reason.

To run the app and look at a page (a screenshot, its console), follow the `run-app` skill (`.claude/skills/run-app/`).

## Deploy

Deploy with `node scripts/deploy.ts <commit>` (docs/reference/develop.md, "Develop", "Deploy"), not step by step by hand.
