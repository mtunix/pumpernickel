# Pumpernickel

The spec is `docs/reference.md`: code that disagrees with it is a bug, or the spec changes in the same commit.

## Commits

The subject is one line of at most 72 characters, in the imperative, saying what changed ("Serve hashed assets as
immutable"). Then a blank line and a body, wrapped at 100: why, how, the numbers measured, the files that matter.
`git log --oneline`, GitHub and the release notes show only the subject.

## Tests: red before green

Every bug fix and every new behaviour starts with a test that goes **red**:

1. Write the test for the behaviour you want.
2. Run it (`npx vitest run <file> -t '<name>'`) and see it fail, for the reason the bug or the missing behaviour gives (not a typo or a missing import).
3. Make the smallest change that turns it green; run it again.
4. Run the whole suite (`npm test`), `npm run typecheck`, `npm run lint` and `npm run format:check` before committing
   (`npm run format` fixes the formatting).

A test that was never red proves nothing. Commit the test with the fix.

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

A behaviour already pinned at a closer seam gets no second test at a wider one; the wider test covers how the pieces join. Expected values come from the spec or a worked example, never recomputed the way the code does.
