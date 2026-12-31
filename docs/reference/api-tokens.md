# API tokens

**API tokens** (`server/auth/api-tokens.ts`, table `api_tokens`; `AUTH=accounts` only): a way into one person's data
for a program (Claude's MCP adapter, `mcp/`, see [MCP adapter](mcp.md); a script).

- **Made** by its person with a session, `POST /api/me/tokens` ([Accounts API](accounts-api.md)): a lasting way into the account, so
  re-authenticated as adding a way in is (Re-authentication in [Ways to sign in](ways-in.md): their own page, a recent sign-in or their password; wrong
  passwords counted as there); or by whoever runs the server, `api-token` on the command line (below). The name is
  trimmed, 1 to 60 characters (as a passkey's); the scope `read` or `write`, asked each time (no default); the end a
  time with its zone (`2027-06-01T00:00:00Z`, `2027-06-01T02:00+02:00`) on a real calendar day of the years 0100 to
  9899, after now, or none. At most **10** a person (those that haven't ended): the 11th is refused (409
  `too-many`), until one is revoked or ends. The token is in that answer, or that output, only: never again. Nor is
  that answer kept for an `Idempotency-Key` (Offline, "Idempotency": the token routes come before it), so the same
  request again makes another token rather than answering this one again.
- **Listed** (`GET /api/me/tokens`, `api-tokens`): the person's that haven't ended, newest first, with when each was
  made and last used and its end; never a token or its hash. **Revoked** (`DELETE /api/me/tokens/:id`,
  `revoke-token`): deleted, so its next request is refused (401 `token`); only the person's own (another's id is
  answered as none). Revoking asks no re-authentication: it takes access away, as signing a device out does. The log
  hears who made or revoked which (`API token: "bea" made a write token "Claude on the laptop".`; the name as JSON,
  so it stays one line), never the token.

- A token is `pn_` and 32 random bytes (base64url); the table keeps its SHA-256, never the token, which is shown once
  and never logged. Each has a name, a scope (`read` or `write`) and an end (`expires_at`, or none: until revoked),
  kept as an ISO time in UTC with a four-digit year, so its text sorts as the time does (the pruning compares the
  text); making a token with an end that is no time, or not in the years 0 to 9999, throws. A stored end that is no
  time counts as passed (the token is refused).
- **Presented as** `Authorization: Bearer pn_…` (the scheme in any case). Another scheme (a proxy's `Basic`) is no
  token: ignored, as if absent. A request with a Bearer header is the token's person's, or nobody's: a token that is
  no token of ours (malformed, wrong, revoked), at or after its end, of a disabled or deleted person, or two Bearer
  headers is refused, whatever cookie comes with it. It is never the device cookie's: with a token the device and its
  session are not looked up, touched or switched, so a token and someone's cookie are the token's person. Found first
  of all, as a session is (the rate limits count per person). A refused one is answered by `tokenScope`, before every
  `/api` route (the public ones and `/api/health` too), with `401 { error, reason: "token" }`; what runs before it
  answers first: the rate limits (429), the check of a change ("Other sites" in [Accounts and sign-in](accounts.md): one that is neither JSON nor says
  `X-Pumpernickel: 1` gets 403 "A change needs Content-Type: application/json …", one from another site 403) and the
  reading of a JSON body (malformed: 400, Express's own answer). With `AUTH=none` or `header` the header is ignored.
- **What a token reaches** (`tokenRoutes`, deny by default): `GET /api/me`, `GET /api/me/token`,
  `GET /api/foods/search`, `GET /api/foods/ref/:id`, `GET` + `POST /api/your-foods`, `GET` + `PUT` + `DELETE
  /api/your-foods/:id`, `GET` + `POST /api/recipes`, `GET` + `PUT /api/recipes/:id`, `GET` + `POST /api/combos`,
  `GET /api/combos/suggestions`, `GET` + `PUT` + `DELETE /api/combos/:id`, `GET` + `PUT /api/meals`, `GET` + `POST
  /api/days/:date/diary`, `POST /api/days/:date/diary/copy` + `/combo`, `GET /api/diary/suggestions`, `PUT` + `DELETE
  /api/diary/:id`, `GET /api/days/:date/status`; and of training (How it counts) `GET /api/days/:date`, `PUT` +
  `DELETE /api/days/:date/exercises/:exerciseId`, `PUT /api/days/:date/extras/:exerciseId`, `PUT
  /api/days/:date/exercises/:exerciseId/sets/:setNumber`, `PUT
  /api/days/:date/exercises/:exerciseId/climbs/:colourId`, `PUT` + `DELETE /api/days/:date/exercises/:exerciseId/skip`, `PUT` + `DELETE
  /api/days/:date/exercises/:exerciseId/instead/:insteadId`, `PUT` + `DELETE /api/days/:date/efforts/:exerciseId`, `PUT
  /api/days/:date/note`, `GET` + `POST /api/exercises`, `PUT /api/exercises/:id`, `PUT /api/exercises/:id/library`,
  `POST /api/exercises/:id/copy`, `POST /api/setup/starter`, `GET /api/exercises/:id/sessions`, `GET
  /api/weeks/:date`, `GET /api/check-in/:date`, `GET /api/groups`, `GET /api/bands`, `GET` + `POST /api/gyms`, `PUT
  /api/gyms/:id`, `GET` + `PUT /api/settings`, `GET /api/records`,
  `GET /api/plans`, `GET` + `POST /api/plan`, `PUT` + `DELETE /api/plan/:id`, `PUT
  /api/plans/:id/days/:weekday/order`, `GET` + `POST /api/holidays`, `PUT` + `DELETE /api/holidays/:id`, `PUT` +
  `DELETE /api/holidays/:id/apart/:exerciseId`, `GET /api/skills`, `GET /api/skills/:id`, `PUT` + `DELETE
  /api/skills/:id/followed`, `POST /api/skills/:id/step`; a `GET` also answers `HEAD`. Each is
  matched as Express matches its route: the whole path, in any case, with one trailing slash or none, a parameter one
  segment, the path undecoded (`%2F` is no slash). Every other `/api` route, the public ones and `/api/health` too,
  answers a token `403 { error, reason: "token-scope" }` (checked before the public routes): a new route is closed to
  tokens until it is added there and here. `server/auth/api-tokens.test.ts` walks the Express app's routes.
  - **Why these training routes**: a leaked `write` token can do whatever they do (each route checks what it is sent
    as for the app), so each was weighed by what it can take away. Each request of the day's writes changes one
    exercise on one date (a swap two): at worst its sets that day (sets done 0, or taken out of the day). A token sends
    as many requests as it likes, though: date by date it can take back every set logged, as it can every diary entry,
    and a `read` token can read every day. (Adding an extra takes nothing back: one on the day already stays as it is.
    Nor does a swap: the planned one keeps its sets, and it is undone only while the other has none.) Against that the
    defences are revoking the token and the backups (Database),
    not the routes. The plans' entries and a day's order change a plan's week, never a set logged, and can be
    written back. The server takes entry writes to an ended plan too (the app shows it read-only), so a token can
    change what earlier days were planned with (their planned sets, and the minutes in all that their activity kcal
    go by): nothing logged changes, and the entry can be written back. A holiday's dates, note and equipment can change at
    any time, an ended holiday's too (as the app allows), and be changed back. `DELETE /api/holidays/:id` refuses an
    ended one (409), but that is no bound: a token that first moves its dates into the future can then delete it, and
    its days follow the usual plan again and its kept-apart sessions count as usual again. Keeping an exercise apart
    changes which session is "Last time", and with it the next-step hint and the next set filled in; nothing logged
    changes. Making an exercise (`POST /api/exercises`, logged as a count, as the app makes one) or copying one
    (`POST /api/exercises/:id/copy`) only adds a row, which a holiday's week may need (Nordic curls instead of
    weighted deadlifts), as does adding from the library (`POST /api/setup/starter`, which can also fill an empty plan
    with a template). Changing one (`PUT /api/exercises/:id`) reaches further: `track` and `measure` decide how every
    set of it is logged and read, archiving takes it out of the plan of today and later ones (restoring it doesn't
    put it back there: its entries are added again), and a setting removed takes its level-ups out of the milestones
    until it is set again (its values stay). It is open so that Claude can set training up as the person can, and as
    no logged set goes with any of it; its library link (`PUT
    /api/exercises/:id/library`) and the gyms (`POST /api/gyms`, `PUT /api/gyms/:id`: nothing of them is ever deleted,
    but the order of the colours is what "harder" goes by) can be put back. The settings (`GET` + `PUT /api/settings`)
    hold the usual equipment, the rest timer and how secondary groups count, and also the units, the language and the
    theme: all choices, none of them data. Following a skill (`PUT` + `DELETE /api/skills/:id/followed`) is such a
    choice too. Moving to a step (`POST /api/skills/:id/step`) does no more than what is open: it adds the step's exercise
    from the library, or links, or restores it, and writes entries of the usual plan, which can be written back. It may
    also start a plan, which `POST /api/plans` stays closed for; but only a copy of the one in force, from today or
    tomorrow, at most one for each day, so no day before is planned anew (but those before the very first plan, when that
    starts today or later, which an entry's write reaches as well), and no plan's start is moved or week deleted; only
    the app deletes it again. The skills' reads say no more than the sessions, the records and the plans do. The rest only read,
    and with the training they read the body weight: `bodyKg` (the 7-day average of the date) in the day, its
    `previous` and `best`, the sessions and the records. The week (`GET /api/weeks/:date`: its start and end, per
    muscle group the sets done and still planned, and as `sources` what these are counted from: each exercise's muscle
    groups, how the person counts secondary ones, and per day its sets planned and done, whether it is skipped and what it was swapped in for)
    carries nothing more than the days and the exercises do, but for that one setting. The weekly check-in (`GET
    /api/check-in/:date`) carries more of the body: the average weight at the week's end and its change, the goal and
    the goal weight, the worked-out energy expenditure and the supplements taken.
  - **Training routes a token doesn't reach, and why** (they are done in the app): deleting an exercise
    (`DELETE /api/exercises/:id`: its sets, plan entries and milestones go, for good; archiving it is open); the
    muscle groups' writes (`POST /api/groups`, `PUT` + `DELETE
    /api/groups/:id`: deleting one takes it off every exercise and out of the weekly sets); the plans over time (`POST
    /api/plans`, `PUT` + `DELETE /api/plans/:id`: a moved start re-plans the days between, deleting the last plan
    deletes its week; rare); a day's setting (`PUT /api/days/:date/exercises/:exerciseId/setting`: from a date on,
    with its level-ups; rare); taking an extra without a set off its day (`DELETE /api/days/:date/extras/:exerciseId`:
    `DELETE …/exercises/:exerciseId` does it); milestones (`GET` + `POST /api/milestones`, `PUT` + `DELETE /api/milestones/:id`:
    entered by hand, rarely; the records include them); the band writes (`POST /api/bands`, `PUT /api/bands/:id`:
    rare; a band's range ranks every set with it anew); the history (`GET /api/history/:date`), the boulders of
    every session (`GET /api/climbs`) and what a skill's move would do (`GET /api/skills/:id/step`): reads no tool needs
    yet, so closed by default; and `GET /api/export.csv` (every set at once, closed as the export is: a leaked `read`
    token would take the whole log in one request).
- **Read or write**: a `read` token reaches only `GET` and `HEAD`; any other method answers `403 { error, reason:
  "read-only" }`, on the list or off it. A `write` token reaches every route on the list. The instance's routes
  (`requireAdmin`) refuse a token with 403, its person an admin or not.
- Last use (`last_used_at`) is written at most once a minute. `GET /api/me/token` tells a program what its token is.
- **Ending**: what ends every session of a person deletes every token of theirs too, in the same transaction
  (`endEverySession`, `server/auth/ending.ts`): disabling them, deleting their account (an admin's delete or their
  own), and using a reset link (with a password or a passkey: a reset is recovery, whoever had the account may have
  made one). Enabling them again or undoing the delete brings none back. Changing the password keeps them. A token at
  or after its end is deleted when it is next presented, as a session is, and by the hourly pruning; one of a
  disabled or deleted person found anyway is refused and deleted the same way.

**API tokens from the command line** (`server/cli.ts`, the same environment; `AUTH=accounts` only, else refused
without opening the database): `node server/cli.ts api-token <username> <read|write> <name> [--expires <time>]` makes
one for that person (not a disabled or deleted one; the name, the end and the 10 at most as above, no
re-authentication: whoever runs it has the server) and prints the token alone on stdout, to pipe it on, and on stderr
what it is (`A write API token "Claude on the laptop" for "marius", until revoked. It is shown this once: keep it as
safe as a password.`). In the container: `docker compose exec pumpernickel node server/cli.ts api-token marius write
"Claude on the laptop"`. `api-tokens <username>` lists theirs as `/api/me/tokens` does, tab-separated under a header
(`id`, `name`, `scope`, `created`, `last used`, `expires`; `never` for none); `revoke-token <username> <id>` revokes
one of theirs. A name is printed as JSON (`"Claude on the laptop"`), here as in the log, so a tab or line break in it
breaks no column or line. Exit codes: 0, 1 (no such person, a disabled or deleted one for `api-token`, a name (an
empty one too) or end not right, 10 already, no such token of theirs, `AUTH` not `accounts`), 2 (usage: a wrong number
of arguments, an empty username or end, a scope other than `read` or `write`).
