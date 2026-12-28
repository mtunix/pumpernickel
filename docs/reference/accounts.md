# Accounts and sign-in

People sign in with a username and password, a passkey, an OpenID Connect provider, or through a sign-in proxy
(`server/auth/`). Several people can be signed in on one device and switch between them (below, "The switcher").
`AUTH` chooses how the server knows who a request is for (README, "Configuration", has every setting):

- **`accounts`** (the default): the device's signed-in person, or a program's API token's (below, "API tokens"). Every
  `/api/*` route but the public ones below answers `401 { error: "Please sign in." }` without one. The pages and built
  files need no sign-in (the app shows its own sign-in page); the data behind them does.
- **`none`**: nobody signs in; every request is the first person's (the oldest admin, `firstUserId`), as before
  there was a login. The server warns at start. The sign-in routes answer 404, `GET /api/me` the first person.
- **`header`**: a proxy in front names the person in a header (below, "AUTH=header"). No session, no cookie of the app.
  Any other value stops the start.

**Public routes** (no sign-in): `GET /api/health`, `GET /api/auth/config`, `POST /api/auth/login`,
`POST /api/auth/logout`, `GET` + `POST /api/auth/setup`, `POST /api/auth/link`, `GET` + `POST /api/auth/invite`,
`GET` + `POST /api/auth/reset`, `POST /api/auth/oidc/start`, `GET /api/auth/oidc/callback`,
`POST /api/auth/passkeys/start` + `/finish`, `GET /api/auth/device`, `POST /api/auth/switch` (the intents that need a
person check for one themselves: linking, adding a passkey, signing in again). `server/auth/routes.test.ts` walks the
Express app's routes and fails on any other that answers without a sign-in.

**Roles**: `admin` or `member`. Both use the app with their own data, and nobody, an admin neither, ever reads anyone
else's: the owner filter is the same for both (no role in it), and an admin's export holds only the admin's rows
(`server/admin-data.test.ts`). An admin also manages the accounts (More → Users, below), changes the food country and
starts the food import (the instance's, `requireAdmin`). The instance always keeps **an admin who can sign in** (not
disabled, with a way in: a password while password sign-in is on, or a login of the OIDC provider set up now, or a
passkey for the current `PUBLIC_URL` while passkeys are on, or with `AUTH=header` having come through the proxy:
`adminCanSignIn` and `changeAccounts`, `server/auth/setup.ts`; a person's ways in, added and removed: `addWayIn`, `removeWayIn`, `removable`, `server/auth/ways-in.ts`): a change of roles or states that would leave none
is refused (409, nothing changed), also one's own, so the setup link (which comes back at start while no admin can sign
in) can't be reached from the app.

**Passwords** (`server/auth/passwords.ts`): scrypt with N=2^15, r=8, p=1 (32 MB each; ~80 ms on a laptop), a random
16-byte salt, stored as `scrypt$N$r$p$salt$hash` (base64), compared with `timingSafeEqual`. A hash made with a lower
cost than the current one is made again at the next sign-in. A sign-in with a name nobody has, a person without a
password does the same work against a stand-in hash and gets the same answer; so does a disabled or deleted person
with a wrong password. Only with the right password is a disabled or deleted person told so (403 `reason: "disabled"`
or `"deleted"`, "ask your admin"): that tells nothing about whether a name is someone's to anyone without the
password. At most 2 hashes run
at once (the others wait), so a burst of sign-ins can't take a small server's memory. Passwords: 10 to 256 characters
(code points, after Unicode NFC), nothing else required. Usernames (`server/platform/users.ts`): trimmed and
lower-cased, 1 to 64 of `a–z`, `0–9`, `.`, `_`, `-`. The display name is free text (1 to 100 characters).

**Devices and sessions** (`server/auth/sessions.ts`, tables `devices`, `sessions`):

- A browser is a **device**: the cookie `pn_device` holds 32 random bytes (base64url); the table keeps only their
  SHA-256. Cookie: `HttpOnly; SameSite=Lax; Path=/`, `Max-Age` a year, `Secure` per `COOKIE_SECURE` (`auto`: when the
  request came over HTTPS, `req.secure`, which believes `X-Forwarded-Proto` only with `TRUST_PROXY`; `true`; `false`).
- A device holds one **session** per person signed in on it; its active person's session answers (switching who is
  active: "The switcher" below). A session ends
  `SESSION_DAYS` (30) after its last use and a year after signing in at the latest. Last use is written at most once
  a minute per session. An ended session, or one of a disabled person, is deleted when it is next presented; the rest
  are pruned once an hour (with devices without a session unused for `SESSION_DAYS`, links a month after they
  expired, and API tokens at their end).
- **Signing in** always gives the device a new token: a cookie the client chose, or one someone else knows, never
  becomes a signed-in one. A device the old cookie names is kept, with the others signed in on it; the person's
  earlier session on it is replaced. **Signing out** ends the person's session on the device; nobody is active then,
  and the cookie is deleted once no session is left on the device. `POST /api/auth/logout { userId }` names whom: a
  page signs out its own person, never whoever another tab made active since; another person on the device than the
  active one is signed out without a PIN (it takes access away, gives none), and the active one stays. **Changing the password** ends the person's other
  sessions (and their unused sign-in links), not their API tokens.

**API tokens** (`server/auth/api-tokens.ts`, table `api_tokens`; `AUTH=accounts` only): a way into one person's data
for a program (Claude's MCP adapter, `mcp/`, see Code; a script).

- **Made** by its person with a session, `POST /api/me/tokens` (The API, below): a lasting way into the account, so
  re-authenticated as adding a way in is (Re-authentication: their own page, a recent sign-in or their password; wrong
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
  answers first: the rate limits (429), the check of a change ("Other sites" below: one that is neither JSON nor says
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

**The first admin** (`server/auth/setup.ts`): the migrations made an admin `admin` without a password, who holds the
data there was. At start, while no admin who isn't disabled has a password:

- with `ADMIN_USERNAME` and `ADMIN_PASSWORD` set, they become that admin's username and password (the log says so;
  a username someone else has stops the start). Once an admin has a password they are not used (the log says so too):
  a password is never overwritten.
- else the log gets a **setup link**: `Setup: open <PUBLIC_URL or http://<this server>>/setup/admin?token=… to choose
  the admin's username and password (valid 24 hours, once; a restart makes a new link). The data already here becomes
  theirs.` Each start makes a new one, and the ones before stop working. The page there asks
  `GET /api/auth/setup?token=` and sends `POST /api/auth/setup`. Once an admin can sign in, the setup is closed: both
  answer 404 with `reason: "closed"`, and `GET /api/auth/config` says `setupPending: false`.

**Sign-in link from the command line** (`server/cli.ts`): `node server/cli.ts login-link <username>` (in the
container: `docker compose exec pumpernickel node server/cli.ts login-link <username>`) prints
`<PUBLIC_URL or http://<this server>>/login/link?token=…`. It reads the server's own environment (`DATABASE_URL` or
`DB_PATH`, `AUTH`, `PUBLIC_URL`) and may run while the server runs (SQLite waits up to 5 seconds for the other's
lock). The link works once, for 15 minutes; a newer one for the person replaces it; a disabled (or deleted) person gets none. The
page there sends `POST /api/auth/link` (a POST: a preview of the address doesn't use it up). It works with password
login off too. Signed in by it, the person may set a new password without the current one for 15 minutes (not once
the switcher switched into that session: Re-authentication). The
server's log says who used a link, never the token. Exit codes: 0, 1 (no such person, disabled, `AUTH=none`, no
SQLite file at `DB_PATH`: none is made), 2 (usage). The command line's
commands for API tokens are below, those for the database (`backup`, `migrate-dry-run`, `row-counts`) under Database.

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

**Links** (`server/auth/links.ts` makes and checks them; `server/auth/redeem.ts`, `checkRedemption` and
`redeemLink`, uses one, whatever it is completed with) are rows of `invites`: the SHA-256 of a 32-byte random token, kind, person, expiry,
when used (and for an invite its role, the admin's note, and once used, the person it made). The token is only ever in
the link: the server's log and the admin's lists never show it. A link is marked used in the same transaction as what
it does, only where it wasn't yet, so of two requests with one link only one gets through; what is typed is checked
before it is spent (a typo or a taken username leaves it working), and what can change meanwhile (the setup open, the
person not disabled, the username free) is checked again as it is spent. The kinds and how long they work:

| Kind | Made by | Works | Does |
|---|---|---|---|
| `setup` | the server at start, while no admin can sign in | 24 hours | claims the first admin |
| `login` | `node server/cli.ts login-link <username>` | 15 minutes | signs the person in (a new password without the old one for 15 minutes) |
| `invite` | an admin, More → Users | 7 days | makes one new person with the invite's role, signs them in |
| `reset` | an admin, for a person, More → Users | 24 hours | sets the person's new password, ends every session of theirs, revokes their API tokens, signs them in |

A reset link works a day rather than a week: whoever holds it can take the account over, so it should not lie around;
a day is enough to send it through a chat and use it. A new `login` or `reset` link for a person replaces their unused
one; several invites may be open at once. Disabling or deleting a person, and a password change, end their unused
`login` and `reset` links. An admin's invites and reset links work only while that admin is an admin who can sign
in: disabled, deleted or made a member, their open links answer "not valid". Links are pruned a month after they expired (used or not, kept until then so a page can say
"used" or "expired" rather than "not valid").

**People** (`server/auth/people.ts`, admins only): every route is under `/api/admin`, behind one check for the whole
prefix (`app.use`, so another case or a trailing slash meets it too): a member gets 403 "Only an admin can manage the
people here.", `AUTH=none` 404. The list shows each person's username, display name, role, when they joined and last
signed in, and whether they are disabled or deleted (until when): nothing of their data, not even how much there is.

- **Disable**: they can't sign in, every session of theirs ends and every API token of theirs is deleted, at once (on
  every device: the device has nobody active from its next request on), and the background work (reminders,
  completing past days) skips them. Their data stays. **Enable** undoes it, but for the tokens: they stay gone.
- **Delete** (an admin's, or the person's own in More → Account with their password): disabled now, with
  `delete_after` = 30 days later; signed out everywhere, their API tokens deleted (undoing the delete brings none back).
  Until then an admin can **undo the delete** (the account is
  as it was before: enabled, or still disabled when it was disabled before the delete). Then the purge (`server/auth/purge.ts`, at start and once a day) removes the account and
  every row of theirs in every table (ON DELETE CASCADE from `users`), their sessions, links and API tokens; invites they made stay,
  without their maker. The log says how many accounts went, never whose (the delete itself was logged with the username
  when it was made). During the 30 days the person can't sign in, so not export either: whoever wants their data first
  asks an admin to undo the delete, signs in, downloads it (More → Account or Data) and deletes again. Deleting one's
  own account asks to download first.
- An admin can't disable or delete **their own** account in the list (More → Account deletes it, with the password),
  and nobody can disable, delete or demote **the last admin who can sign in**. Changes of accounts run one at a time
  in the server (one process), so two admins demoting each other at once can't both get through.
- The log hears every admin action with both usernames (`People: "ann" disabled "bea".`), never a link.

**`PASSWORD_LOGIN=false`** switches the password off: `POST /api/auth/login`, `POST /api/auth/password`, the password
forms of `POST /api/auth/setup`, `/invite` and `/reset` answer 403, and an admin can make reset links only with passkeys
on (completed with a new passkey). A password
someone has then is no way in: it doesn't count for `adminCanSignIn` (so the setup link comes back at start while no
admin has a provider's login: it can be completed with the provider), nor for the last way in (below), and deleting
one's account doesn't ask for it. It is allowed only with OIDC or passkeys (the command line's link is for
emergencies, not a way to sign in): without either the server refuses to start, and `ADMIN_PASSWORD` with it too.
Invites stay (accepted with the provider or a passkey). `signInMethods` (`server/auth/settings.ts`) lists the ways in:
`password`, `oidc`, `passkey`.

**OIDC** (`server/auth/oidc.ts`, with `AUTH=accounts`): `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` (all three
or none; `OIDC_NAME` the button's name, default the issuer's host) and `PUBLIC_URL` (required: the redirect URI is
`<PUBLIC_URL>/api/auth/oidc/callback`). The issuer must be `https://` (`http://` only for `localhost`, `127.x.x.x` or
`[::1]`), without a query, fragment or user. The library is `openid-client` 6.9.1 (exactly; MIT, with `oauth4webapi`
and `jose`).

- **The flow**: the authorization code flow with PKCE (S256), a `state` and a `nonce`, scopes `openid profile email`.
  `POST /api/auth/oidc/start` (JSON from the app's page, so the CSRF rules apply) makes the verifier, state and nonce
  and keeps them, with what the flow is for (`intent`: `signin`, `invite` with the invite's token, `setup` with the
  setup link's, `link` and `reauth` with the signed-in person's id) and where to go back to (an app path only), in the
  cookie `pn_oidc`: `HttpOnly; SameSite=Lax; Path=/api/auth/oidc`, 10 minutes, `Secure` as `pn_device`. The cookie is
  JSON signed with HMAC-SHA256 under a key of the instance (`instance_settings.oidc_state_key`, 32 random bytes made
  once; compared in constant time; `server/auth/sealed.ts`, with the flow's purpose inside what is signed, so a
  passkey's flow cookie can't stand for it): not encrypted, it holds nothing that is of use without the provider's
  code. `link` and `reauth` need a signed-in person, and the page's person (`X-Pumpernickel-Person`) must be the
  device's active one (401 `reason: "person"`); `link` also a recent sign-in (Re-authentication, below). The answer is
  the provider's address, which the page opens.
- **The callback** (`GET /api/auth/oidc/callback`, `Cache-Control: no-store`) deletes the cookie whatever happens;
  a missing, changed or ended cookie, or a state used before (kept in memory until the flow would have ended), is
  refused. `openid-client` checks the state, sends the code with the verifier (client authentication
  `client_secret_basic`, or `client_secret_post` where the provider lists only that) and checks the ID token: the
  signature by a key of the provider's JWKS (also when it came over TLS), issuer, audience, expiry (30 s of clock skew)
  and the nonce. The person is the provider's `sub` at the issuer; the e-mail address (from the ID token, else
  userinfo) is kept for display only, never matched. The answer is a redirect: `/` (or the path the sign-in began on)
  signed in, `/more/account?oidc=linked` for a link, or a page with `?oidc=<what went wrong>`: `failed`, `cancelled`
  (the provider answered an error), `unavailable`, `not-invited`, `disabled`, `deleted`, `taken` (the login is
  someone else's), `already` (a login of this provider is linked already), `signed-out` (linking, and the person
  isn't signed in on the device any more), `reauth` (linking, and the app was switched to the person since it began), `setup-closed`, `invite-unknown|used|expired`, `link-unknown|used|expired`,
  `reauth-other` (signing in again with a login that isn't the person's), `stale` (signing in again, and the provider
  didn't ask anew).
  The log says what was refused (never a token or code; for the library's refusals only the error's kind, its name and
  code, never its message: `errorKind`).
- **Invited only**: a login signs in the account it is linked to (method `oidc`, a session like a password's; a
  disabled or deleted account is refused with its reason). Else, in a flow begun on an invite's page, it makes the
  invited person (the invite used in the same transaction; the username from `preferred_username` or the e-mail's
  local part, made free with a number where taken; the name from `name`), or on the setup link's page claims the first
  admin likewise (the setup is closed then). Else it is refused and nothing is made.
- **Identities** (table `identities`: `provider` the issuer (`header` for the proxy's names), `subject`, `user_id`,
  `email`, `created_at`; unique per provider and subject; deleted with the person): a person links their login in More
  → Account (`intent: link`; the callback checks the same person is still signed in on the device) and may unlink one
  unless it is their **last way in** (no password, or password sign-in off, and no other login at the current
  issuer): 409 `reason: "lastWayIn"`. Unlinking an admin's last login while it is the last admin who can sign in is
  refused too (409 `reason: "lastAdmin"`, as every change of accounts while no admin can sign in). Unlinking
  a login ends the person's sessions signed in with it (`sessions.identity_id`), but the one unlinking it: a lost
  phone's session doesn't outlive its login. Not in the data export (they are not data of the app).
- **Signing in again** (`intent: reauth`, the "Sign in again" of Re-authentication below): the provider is asked to
  ask the person anew (`prompt=login`, `max_age=0`), and the ID token's `auth_time` must be no older than the flow's
  start (60 s of clock skew); without one, or older (a provider that kept its session despite both), it is refused
  (`stale`, logged). The login must be the one of the person who started it (`reauth-other`). Then the person is signed
  in afresh (a new session, method `oidc`) and the page they were on opens.
- **Discovery** runs at start and is kept. While the provider can't be reached the server starts anyway: the log says
  so, `GET /api/auth/config` says `oidc.available: false` (the button is off, `start` answers 503), and discovery is
  tried again when asked, after 30 seconds, then twice as long each time, up to 15 minutes. One try takes 10 seconds at
  most; `GET /api/auth/config` waits for it 2 seconds, then says `available: false` too, and the try goes on. While the
  button is off, the pages ask the config again every 10 seconds (`client/accounts/provider-back.ts`). Logins linked
  at another issuer (after `OIDC_ISSUER` changed) are kept but don't sign in.

**Re-authentication** (`server/auth/ways-in.ts`, `mayBeginAdding` and at a flow's finish `mayFinishAdding`; the
routes answer with `refuseAdding`, `server/auth/guards.ts`): what makes a lasting way into an account, or lets someone
in, needs the person's own page (`X-Pumpernickel-Person`, 401 `reason: "person"`), and a session that signed in less
than 15 minutes ago and that the switcher hasn't switched into since
(`sessions.switched_in_at`: whoever tapped the name, or knew the PIN, need not be the person), or the person's password
where it is a way in: adding a passkey, linking a provider's login, setting a first password (none before: a passkey or a
provider's login only), making an API token, and an admin's reset link (for anyone, oneself too) and invite. Otherwise 403 `{ error,
reason: "reauth" }` (no password asked of them: sign in again) or 403 "The current password is wrong."; a passkey
or a login being added is refused at its finish too (403 `reauth`, `?oidc=reauth`) when the switcher switched into the
session after the flow began: the one who answers the authenticator or the provider then need not
be the one who began it. The app then
asks the password, or offers "Sign in again" with a passkey or the provider, after which it works: the same everywhere
(`client/accounts/proof.tsx`), and only once the server refused, so nobody is asked for a password it doesn't need.
Someone using a session left open (a shared device) so can't add their own way in, nor make a link that would.
Wrong passwords there count per address and per signed-in person (`reauthLimits`, Rate limits), never per a username in
the body; on an admin's reset link and invite only a wrong password counts, per person only (`linkLimits`). A request
without a password (or with an empty one) is refused with the same 403, but is no guess and counts nothing: the app
sends one first, to learn whether it has to ask. The command line's links and API tokens don't ask (whoever runs it
has the server). Not asked: removing a passkey or a login (not the last way in), revoking an API token, a PIN, the name,
deleting one's own account without a password (it asks the password where there is one; someone without one can delete from any session of theirs, also an old one: the account
is only marked deleted, and an admin can undo it for 30 days).

**Passkeys** (`server/auth/passkeys.ts`, WebAuthn with `@simplewebauthn/server` 14.2.0, the page
`@simplewebauthn/browser` 14.2.0; both MIT):

- **When on**: with `AUTH=accounts`, `PASSKEYS` not `false`, and a `PUBLIC_URL` WebAuthn works at: `https://` with a
  domain name, or `http://localhost` (or `*.localhost`); never an IP address. Its hostname is the **RP ID** (the domain
  passkeys are made for), its origin the only page address an answer may come from; never the request's `Host` or
  `X-Forwarded-*`. `PASSKEYS` unset with another `PUBLIC_URL`: off, the start logs why; `PASSKEYS=true` then stops the
  start, as it does with `AUTH=header` or `none`. `GET /api/auth/config` says `passkeys: { origin }`, and `methods`
  has `"passkey"`; the app offers passkeys only when the page is at that origin (elsewhere a note: "Passkeys work at
  …") and the browser has WebAuthn.
- **A flow**: `POST /api/auth/passkeys/start { intent, … }` answers the options for the browser and keeps the
  challenge, with the intent (and the person, session, token or names it is for), in the cookie `pn_passkey`
  (`HttpOnly; SameSite=Strict; Path=/api/auth/passkeys`, 5 minutes, `Secure` as `pn_device`), sealed as `pn_oidc` is
  but under a key of its own (`instance_settings.passkey_flow_key`) and the purpose `passkey`. `POST
  /api/auth/passkeys/finish { response, name? }` deletes the cookie whatever comes of it; a flow that is missing,
  changed, ended, of another purpose, or used before (used challenges are kept in memory until they end) is 400
  `reason: "flow"`, logged, nothing changed. The answer is checked against the challenge, the origin, the RP ID, the
  type, the algorithm (ES256, EdDSA, RS256) and **user verification** (required: a passkey stands for a password, so
  holding the device is not enough). Attestation is `none` (no device model checked or kept); synced passkeys are
  fine. Resident keys are asked for (`residentKey: required`, so signing in needs no username), but the server can't
  check that the authenticator made one (the browser's word for it, `credProps`, isn't signed and isn't read); one that didn't works only where the browser knows
  it.
- **Intents**: `signin` (discoverable: no username; the passkey is found by its credential id among those for this RP
  ID; its user handle (the UTF-8 of the person's id), when sent, must be its person's; the signature; then the counter: above the
  stored one unless both are 0, as synced passkeys send, else refused and logged as "a cloned passkey, maybe"; the
  counter is written only where it is still the one read, so one answer can't sign in twice; a disabled or deleted
  person is told so only after all that; method `passkey`). `add` (the device's active person, who must be the page's
  too, named in its header (401 `person` otherwise), with a recent sign-in or the password; at the finish the same person and session still active
  (401 `signed-out`); at most 20 per person at this RP ID, 409 `too-many`; a credential id someone has, 409 `taken`).
  `invite`, `setup`, `reset`: as their password forms, every field checked at the start before the link is used, the
  link used at the finish in the transaction that stores the passkey; a reset ends every other session of the person
  and keeps their other passkeys **and a password they had** (it stays valid: they change it in More → Account, or
  an admin switches password sign-in off). If a finish is refused after the browser made the passkey (an invite used
  meanwhile, a name taken meanwhile, a lost connection), the authenticator keeps a passkey the server never stored; it
  signs in nobody (unknown), and the person removes it in the device's settings.
- **The person's passkeys**: `GET`, `PUT` (rename, 1 to 60 characters), `DELETE /api/auth/passkeys/:id`: their own at
  this RP ID only (another's id: 404, as one that doesn't exist); never the last way in (409 `lastWayIn`), never the
  last admin's (409 `lastAdmin`). Removing a passkey ends the person's sessions signed in with it
  (`sessions.passkey_id`: signing in, or an invite, the setup or a reset link completed with it), but the one removing
  it: a lost phone's session doesn't outlive its passkey. A new passkey's name is cut to 60 characters, "Passkey" when empty. Only passkeys
  for the current RP ID count: as ways in, for the admin check, for signing in. **A changed `PUBLIC_URL` host** makes
  every passkey made before count for nothing (kept, but listed nowhere and no way in).
- The log says what was refused in words of its own (the flow, another origin or RP ID, no user verification, the
  counter, a wrong signature), never what the browser sent; and who added a passkey or used one on an invite, setup or
  reset link.

**The switcher** (`server/auth/switch.ts`, `client/accounts/Switcher.tsx`; `AUTH=accounts` only, else the routes answer as the
other sign-in routes there): several people signed in on one device (a browser), one of them active. The server keeps
who is active (`devices.active_user_id`) and answers every request for that one only: a page or queued change that
names someone else in `X-Pumpernickel-Person` gets 401 `person`. Switching is a request, so the PIN is checked by the
server, never by the page.

- `GET /api/auth/device` (from the device cookie alone, also while nobody is active; without it an empty list): the
  people with a live session on this device (not ended, not disabled), oldest sign-in first: `{ id, username,
  displayName, hasPin, active }`. Names only.
- `POST /api/auth/switch { userId, pin? }`: makes that person active (their session on this device must be live and
  they enabled, else whatever is left of it goes: 404 `signed-out`; already active: 200 `Me`), no new device token.
  `{ userId: null }` is **Lock**: nobody active (204); the chooser shows, and each PIN is asked again.
- **The PIN** (`PUT /api/me/pin { pin }`, 4 to 6 digits, `DELETE /api/me/pin`; the active person's, no password
  asked): stored as a password is (scrypt) in `users.switch_pin_hash`; `Me.hasPin`. It is the **person's, not the
  device's**: it is asked on every device they are signed in on. Someone using a person's session without a PIN can
  set one for them: the owner then can't switch to themselves on any of their devices without it, until they sign in
  again (a full sign-in asks no PIN) and change or remove it in More → Account. That is the worst it allows. Without a PIN sent: 403 `reason: "pin"`, not
  counted. A try is **counted before it is checked** (`sessions.pin_failures`, compare-and-set): tries sent at once
  never get more than five checked (a sixth is answered "wait", unchecked); a wrong one 403 `{ reason: "pin",
  triesLeft }`; the fifth wrong one ends that session (`pin-locked`, logged with the username, never the PIN; the
  cookie deleted if nobody is left). The count is per session, so per device: five wrong ones on one device end only
  the session on that device, the person's sessions elsewhere stay. A right one, or a new sign-in, sets the count
  back to 0. Switching counts in no
  sign-in limit (a household's shared address), only the general one. A PIN is never a way in: not accepted where a
  password is, not counted as a way in (`removable`, `removeWayIn`) or by `adminCanSignIn`.
- **What it protects**: someone else at this browser can't switch to a person with a PIN, and so can't see their data
  in the app or change it on the server through this device. It doesn't encrypt what the device keeps for them
  offline (IndexedDB, Cache, localStorage: readable with the browser's developer tools), and is no way in from
  anywhere else. Without a PIN, anyone at the device switches to them with one tap, admins included; so does whoever
  has the device's cookie (`pn_device`, stolen from the browser): it reaches every person signed in there without a
  PIN, not only the active one (an admin gains
  nothing there a member doesn't). A 4-digit PIN guessed in 5 tries: 0.05 %; whoever has the database can try all of
  them against the hash in hours, so a PIN should not be one used elsewhere. Who needs more uses their own browser
  profile or device.
- **The app**: the header's button (the active person's initials) opens "Who's using this?": the other people on the
  device (a lock for those with a PIN, how many of their changes wait on this device: their IndexedDB queue, opened
  without creating it), tap to switch (the PIN asked in a dialog with the tries left; after the fifth: signed out
  there, sign in again), **Add person** (the sign-in page with Cancel back; any way of signing in there adds the
  person next to the others; with a PIN the active person is locked first, so the way back is the chooser and their
  PIN), **Lock** (shown with a PIN), sign out oneself (as More → Sign out) or another (their
  waiting changes counted first; then `logout { userId }` and their data on the device deleted). Switching needs a
  connection. While nobody is active and people are signed in on the device, every address shows the chooser
  ("Who's using this?", and "Sign in someone else"). Someone signed out by wrong PINs keeps their data on the device
  while changes of theirs wait (sent when they sign in here again), else it is deleted.
- **On a switch** the page forgets everything of the person before: `showDataOf` (`client/offline/person-data.ts`)
  unloads the queue (what is still being sent finishes first), the saved answers, loaded data, the sync status, the
  settings shown, and opens the new person's database; the app remounts at `/` (no address of the person before
  stays). An answer or change of the person before still on its way is kept for nobody (`client/common/api.ts`,
  `client/offline/queue.ts`: they check who is shown when they land). Other tabs hear of every sign-in, sign-out,
  switch and lock on the BroadcastChannel `pumpernickel-account` (`{ type: "changed" }`, nothing else) and ask
  `GET /api/me` again.

**AUTH=header** (`server/auth/header.ts`): `AUTH_HEADER` (the header's name; not one the app or browsers use, such as
`Cookie`, `Host`, `Origin` or `X-Forwarded-For`), `AUTH_TRUSTED_PROXIES` (addresses and ranges, IPv4 and IPv6),
`AUTH_ADMINS` (at least one name). `ADMIN_*` and `OIDC_*` don't go with it (the start stops); `PASSWORD_LOGIN` has
no effect. The `AUTH_*` settings with another mode stop the start too (a typo).

- The header counts only when the request's **TCP peer** (the connection, never `X-Forwarded-For` or `TRUST_PROXY`) is
  one of `AUTH_TRUSTED_PROXIES` (`::ffff:`-mapped IPv4 as IPv4). From anywhere else it is ignored: nobody is signed in
  (401), and the log says once per address (at most 200 addresses) that a header came from there, never its value.
  `/api/health` doesn't look.
- A name is trimmed and lower-cased; 1 to 254 visible ASCII characters without a comma (a comma: the proxy appended to
  a client's header), else 401. Who it is, in this order: the account it signed in to before (an identity with
  provider `header`); an account of before (`AUTH=accounts`) with that username and no proxy name yet; a name in
  `AUTH_ADMINS` while the first admin was never claimed (no password, no identity): that person takes it over, with the
  data (the username becomes theirs, the name stays); else a new account (username from the name, made free with a
  number where taken; with its own start, as an invited person). Requests of one new name at once make one account.
  The names are believed as they come: whoever the proxy lets in under a name is that person here, and a name that is
  an account's username (from `AUTH=accounts`) or in `AUTH_ADMINS` gets that account, its data, or the admin role.
  The proxy's identity provider must therefore not let people register a name or change their own (no open
  sign-up): the README says so with the setup.
- **Roles follow `AUTH_ADMINS`** at every request: in it, admin; else member. The last admin who came through the
  proxy is not made a member until another admin has come (the log says so; tried again a minute later), so there is
  always one. More → Users: disabling, enabling, deleting and undoing work; role changes, invites and reset links
  answer 409.
- **No session**: every request is whoever the header names, so signing out at the proxy (or a different person)
  takes effect with the next request. The routes of passwords, links and sessions answer 404 `reason: "proxy"`
  (`login`, `logout`, `link`, `invite`, `reset`, `password`, `sessions`, `/api/me/tokens`; `setup` answers 404
  `reason: "closed"`), and the command line's
  `login-link` and API token commands refuse. Deleting one's own account works (asked once more, no password). A disabled or deleted account
  is refused with 403 `{ error, reason: "disabled" | "deleted" }` on every route that needs a person. Last sign-in is
  written at most once a minute. The CSRF rules apply as always (the proxy's cookie goes along with other sites'
  requests).

**Other sites** (`server/auth/csrf.ts`): before a body is read, with and without sign-in, every request but `GET`,
`HEAD` and `OPTIONS` needs `Content-Type: application/json` or the header `X-Pumpernickel: 1` (403 `{ error }`
otherwise, in English): a form on another site can send neither, and a script on another site can't without CORS,
which the server never allows. The app's one change that isn't JSON, the ONT upload (`application/zip`), sends the
header. A sent `Origin` must be this server's (else 403): the same scheme, host and port as the request (the
forwarded ones where `TRUST_PROXY` believes the proxy), or `https` where the server itself sees `http` (a proxy that
does HTTPS without `TRUST_PROXY`), or `PUBLIC_URL`'s. `Origin: null` is refused. A request without `Origin` is judged
by its content type alone. The first refusal from each `Origin` is logged, with what to set if it is the app itself
behind a proxy that changes the host name. `SameSite=Lax` keeps the cookie off other sites' requests as well.

**Security headers** (`server/platform/headers.ts`, first in `createApp`): every answer (the API's, the built app's
files, refusals, downloads) has `X-Content-Type-Options: nosniff` (a file is what its `Content-Type` says: the service
worker JavaScript, the manifest a manifest), `Referrer-Policy: same-origin` (a link's address with its token goes to
no other site) and `Content-Security-Policy: frame-ancestors 'none'` (no other page shows the app in a frame); no
`X-Powered-By`. Not a whole Content-Security-Policy. (Express's own 404 page of a path nothing answers keeps its
stricter `default-src 'none'`.) Tests: `server/platform/headers.test.ts`.

**Errors no route answers** (`server/platform/errors.ts`, last in `createApp` and in `serveClient`): under `/api` every
one is JSON, `{ error }` in the language the request asks for: 413 a body too large (over 100 KB), 415 or 400 one that
can't be read (another charset or encoding, not JSON) or a `%` in the path that stands for nothing, 404 a route there
isn't, 500 a fault of the server's. A NUL character in a text or in the address is a 400 as well
(`server/platform/json-body.ts`): neither database can take it. Elsewhere it is a line of text. Never the error's own words, the stack or a path of
the server, whatever `NODE_ENV` says. The log has a line for each: the method and the path without its query (a link's
token stands there), then for a fault the stack, for a refusal only its kind (`POST /api/auth/login: 400
entity.parse.failed`). Never the body, a header or a cookie: a message that can quote what was sent (JSON's, some of the
database's) is left out. Once an answer has begun, the connection is broken off. Tests:
`server/platform/errors.test.ts`.

**Rate limits** (see Rate limits): failed sign-ins count per address and per username, failed passkey sign-ins per
address; a signed-in person's wrong passwords (Re-authentication) per address and per person.

**Offline changes**: the offline queue's changes are replayed with the device's cookie. When the session ended in
between, they get 401 like any request: idempotency keys are per person and looked up after the sign-in check, so a
change is never replayed as someone else's.

## The API

Shapes as JSON; errors are `{ error }` in the request's language unless noted. `Me` is
`{ id, username, displayName, role: "admin" | "member", first, auth: "accounts" | "header" | "none", methods,
hasPassword, hasPin }` (`methods`: the ways to sign in this server offers, `"password"`, `"oidc"` and `"passkey"`;
empty with `AUTH=none` or `header`; `first`: whether this is the oldest account, whose is what a device kept from
before there were accounts; `hasPassword`: a password that is a way in now, so asked where one is; `hasPin`: a PIN for
switching; both false outside `AUTH=accounts`).

| Route | Request | Answers |
|---|---|---|
| `GET /api/auth/config` | | 200 `{ auth: "accounts" \| "header" \| "none", methods, setupPending, oidc?, passkeys? }` (`setupPending`: no admin can sign in yet; open the setup link from the log; `methods` has `"oidc"` only while the provider can be reached; `oidc: { name, available }` with OIDC set up; `passkeys: { origin }` while they are on) |
| `POST /api/auth/login` | `{ username, password }` | 200 `Me` + cookie; 400 (not two strings, English); 401 "Wrong username or password." (also for a name nobody has, no password, or a disabled person's wrong password); 403 `{ error, reason: "disabled" \| "deleted" }` the right password of a disabled or deleted account; 403 password login off; 404 `AUTH=none`; 429 too many failed sign-ins |
| `POST /api/auth/logout` | `{ userId? }` | 204 (also when nobody was signed in): the active person signed out, or the one `userId` names (another person on the device: they alone, the active one stays; no PIN); the cookie is deleted when no session is left on the device; 404 `AUTH=none` |
| `GET /api/auth/setup?token=` | | 200 `{ username, displayName }` (the admin it claims); 404 `{ error, reason: "closed" \| "unknown" \| "used" \| "expired" }` |
| `POST /api/auth/setup` | `{ token, username, displayName, password }` | 200 `Me` + cookie (method `setup`); 400 a field that isn't right, or a username someone else has (checked first: the link isn't spent); 404 as above |
| `POST /api/auth/link` | `{ token }` | 200 `Me` + cookie (method `link`); 404 `{ error, reason: "unknown" \| "used" \| "expired" }` (also a person disabled since); 404 `AUTH=none` |
| `GET /api/auth/invite?token=` | | 200 `{ role }`; 404 `{ error, reason: "unknown" \| "used" \| "expired" }`; 404 `AUTH=none` |
| `POST /api/auth/invite` | `{ token, username, displayName, password }` | 200 `Me` + cookie (method `invite`): the new person, with the invite's role and their own first plan; 400 a field that isn't right, or "This username is taken already." (checked first: the invite isn't spent; only after the invite was found valid, so only its holder learns whether a name is taken); 403 password login off; 404 as above |
| `GET /api/auth/reset?token=` | | 200 `{ username, displayName }`; 404 as above (also a person disabled since) |
| `POST /api/auth/reset` | `{ token, password }` | 200 `Me` + cookie (method `reset`); every other session of theirs ended, every API token revoked; 400 the password; 403 password login off; 404 as above |
| `GET /api/me` | | 200 `Me`; 401 not signed in |
| `GET /api/me/token` | | 200 `{ id, name, scope: "read" \| "write", createdAt, expiresAt }` (the API token asking; `expiresAt` null: until revoked); 404 a request without one (a session's) |
| `PUT /api/me` | `{ displayName }` | 200 `Me`; 400 not 1 to 100 characters |
| `POST /api/me/delete` | `{ password }` | 200 `{ deleteAfter }`: deleted (30 days), every session ended, this one too (the cookie deleted when nobody is left on the device); 403 wrong password (not asked of someone without one that is a way in: `Me.hasPassword`); 409 the last admin who can sign in; 429 (per address and per person); 404 `AUTH=none` |
| `POST /api/auth/password` | `{ current, next }` | 200 `{ signedOut }` (the number of other sessions ended); 403 wrong current; 401 `reason: "person"` a first password (none before) from a page not the person's; 403 `reason: "reauth"` a first password more than 15 minutes after signing in; 400 `next` too short or long; 429 (per address and per person); `current` is not needed when there is no password yet, or within 15 minutes of signing in by a link |
| `POST /api/auth/oidc/start` | `{ intent: "signin" \| "invite" \| "setup" \| "link" \| "reauth", token?, returnTo?, password? }` | 200 `{ url }` (the provider's page) + the `pn_oidc` cookie; 400 intent; 401 `link` or `reauth` without a signed-in person, or for a page of someone else (`reason: "person"`); 403 `link` without a recent sign-in (`reason: "reauth"`) or with a wrong password; 404 an invite or setup link that doesn't work (`reason` as above, `closed`), or no OIDC (`reason: "off"`); 429 `link` (per address and per person); 503 the provider can't be reached (`reason: "unavailable"`) |
| `POST /api/auth/passkeys/start` | `{ intent: "signin" \| "add" \| "invite" \| "setup" \| "reset", token?, username?, displayName?, password? }` | 200 `{ options }` (for `navigator.credentials`) + the `pn_passkey` cookie; 400 intent, a field, a username taken; 401 `add` without a signed-in person, or for a page of someone else (`reason: "person"`); 403 `add` without a recent sign-in (`reason: "reauth"`) or with a wrong password; 404 a link that doesn't work (`reason`), the setup closed, passkeys off (`reason: "off"`); 409 `too-many` (20); 429 `add` (per address and per person) |
| `POST /api/auth/passkeys/finish` | `{ response, name? }` | 200 `Me` + cookie (`signin`, `invite`, `setup`, `reset`; method `passkey`), 201 `{ id, name, createdAt, lastUsedAt, backedUp, removable }` (`add`); 400 `reason: "flow"` (missing, changed, ended or used), `failed` (a new passkey refused), a username taken meanwhile; 401 `unknown` (no such passkey here), `failed` (refused), `signed-out` (`add`: not the same person and session any more), `person`; 403 `disabled` / `deleted` (only after the passkey checked out); 404 a link that doesn't work any more; 409 `taken`, `too-many`; 429 failed ones per address |
| `GET /api/auth/passkeys` | | 200 `[{ id, name, createdAt, lastUsedAt, backedUp, removable }]`, the person's at the current RP ID (`backedUp`: synced; `removable`: not the last way in) |
| `PUT /api/auth/passkeys/:id` | `{ name }` | 200 the row; 400 not 1 to 60 characters; 404 none of the person's |
| `DELETE /api/auth/passkeys/:id` | | 204; 404 none of the person's; 409 `lastWayIn`, `lastAdmin` |
| `GET /api/auth/device` | | 200 `{ people: [{ id, username, displayName, hasPin, active }] }`, signed in on this device, oldest sign-in first (no cookie: `[]`) |
| `POST /api/auth/switch` | `{ userId: string \| null, pin? }` | 200 `Me` (now active); 204 `null`: nobody active (lock); 400 `userId`; 401 no device; 403 `{ reason: "pin", triesLeft }` (none sent, wrong, or tries still being checked), `{ reason: "pin-locked" }` (the fifth wrong: signed out on this device); 404 `signed-out` (not signed in on this device, ended, disabled) |
| `PUT /api/me/pin` | `{ pin }` | 204; 400 not 4 to 6 digits |
| `DELETE /api/me/pin` | | 204 |
| `GET /api/auth/oidc/callback` | `?code&state` or `?error` from the provider | 302 to the app (above); 404 no OIDC |
| `GET /api/auth/identities` | | 200 `[{ id, provider, email, createdAt, removable }]` (`provider`: `OIDC_NAME`; `removable`: not the last way in) |
| `DELETE /api/auth/identities/:id` | | 204; 404 none of the person's; 409 `lastWayIn`, `lastAdmin` |
| `GET /api/auth/sessions` | | 200 `[{ id, current, userAgent, method: "password" \| "link" \| "setup" \| "invite" \| "reset" \| "oidc" \| "passkey", signedInAt, lastUsedAt, endsAt }]`, the person's sessions on every device, last used first |
| `DELETE /api/auth/sessions/:id` | | 204 (the asking device's own: as signing out); 404 none of the person's |
| `GET /api/me/tokens` | | 200 `[{ id, name, scope: "read" \| "write", createdAt, lastUsedAt, expiresAt }]`, the person's API tokens that haven't ended, newest first (`lastUsedAt` null: never used; `expiresAt` null: until revoked); never a token; 404 `AUTH=none`, `header` (`reason: "proxy"`) |
| `POST /api/me/tokens` | `{ name, scope: "read" \| "write", expiresAt?, password? }` | 201 `{ id, name, scope, token, createdAt, expiresAt }` (`token` in this answer only; `expiresAt` in UTC); 400 the name (not 1 to 60 characters), scope (English), `expiresAt` not a time with its zone (English) or not after now; 401 `reason: "person"` from a page not the person's; 403 `reason: "reauth"` / wrong password (Re-authentication); 409 `reason: "too-many"` (10 already); 429 (wrong passwords, per address and per person); 404 `AUTH=none`, `header` |
| `DELETE /api/me/tokens/:id` | | 204, revoked; 404 none of the person's (another's alike); 404 `AUTH=none`, `header` |

The admin's routes (`Person` = `{ id, username, displayName, role, createdAt, lastSignInAt, disabledAt, deleteAfter,
you }`, `you`: the admin asking; times ISO; a member gets 403, `AUTH=none` 404):

| Route | Request | Answers |
|---|---|---|
| `GET /api/admin/users` | | 200 `[Person]`, oldest first |
| `PUT /api/admin/users/:id/role` | `{ role: "admin" \| "member" }` | 200 `Person`; 400 role (English); 404 no such person; 409 the last admin who can sign in, or `AUTH=header` (`AUTH_ADMINS` decides) |
| `POST /api/admin/users/:id/disable` | | 200 `Person` (a second time keeps the first moment); 404; 409 oneself, or the last admin |
| `POST /api/admin/users/:id/enable` | | 200 `Person`; 404; 409 deleted (undo the delete instead) |
| `POST /api/admin/users/:id/delete` | | 200 `Person` with `deleteAfter` 30 days on (a second time keeps it); 404; 409 oneself, or the last admin |
| `POST /api/admin/users/:id/restore` | | 200 `Person`, enabled; 404; 409 not deleted |
| `POST /api/admin/users/:id/reset-link` | `{ password? }` | 200 `{ link, expiresAt }` (`link`: `PUBLIC_URL/reset?token=…`, or `/reset?token=…` without it: the page adds its own address); 401 `reason: "person"` from a page not the admin's; 403 neither password sign-in nor passkeys on; 403 `reason: "reauth"` / wrong password (Re-authentication); 404; 409 disabled, or `AUTH=header`; 429 (wrong passwords, per person) |
| `GET /api/admin/invites` | | 200 `[{ id, role, note, createdAt, expiresAt, createdBy }]`, the ones that work (not used, withdrawn or expired, and made by someone who is still an admin), newest first; `id` is the token's SHA-256 (never the link), `createdBy` a username |
| `POST /api/admin/invites` | `{ role, note?, password? }` | 201 `{ link, invite }` (the link only in this answer); 400 role, or a note over 100 characters; 401 `reason: "person"` from a page not the admin's; 403 no way to accept it (password sign-in off, no OIDC, no passkeys); 403 `reason: "reauth"` / wrong password (Re-authentication); 409 `AUTH=header`; 429 (wrong passwords, per person) |
| `DELETE /api/admin/invites/:id` | | 204; 404 no such open invite |

Every route behind the sign-in answers 401 `{ error: "Please sign in." }` without one, 401 `{ error, reason: "token" }`
with a refused API token; a change from another site 403 (above). A request may say whose data it is for with
`X-Pumpernickel-Person: <user id>` (the app sends it with every request of a signed-in person's page and offline
queue): when someone else is the device's active person by now (signed in in another tab, or switched), it is answered 401 `{ error, reason: "person" }` instead, so a page or a queued
change of one person never reads or writes another's data. Without the header, the active person's answer as before.
The public routes that act for the signed-in person check it too (`server/platform/request-em.ts`): adding a passkey (start and
finish) and linking a provider's login need it, and refuse a request without it the same way (`notTheirPage`: the app
always sends it, so only an old version of a page or a script doesn't), as setting a first password and an admin's
reset link and invite do (behind the sign-in, so a header naming someone else is refused already); signing in again with the provider refuses
one that names someone else (`namesSomeoneElse`). Who sends no header
(sign-ins, `GET /api/me`, the switcher's routes) acts on what it names itself: `switch` and `logout` take a `userId`.

- Tests: `server/auth/` — `passwords.test.ts`, `cookies.test.ts`, `settings.test.ts`, `entities.test.ts` (on every
  database), `routes.test.ts` (sign-in and out, the cookie's flags, expiry, last use, two people on a device, the
  password, sessions, the 401 for every route), `setup.test.ts` (the start, the setup routes), `link.test.ts` (the
  command line), `csrf.test.ts`,
  `limits.test.ts` (failed sign-ins with the real numbers; an API token's requests per person, its refused ones not in
  the stricter groups), `sessions.test.ts`
  (pruning, also API tokens, on every database), `api-tokens.test.ts` (a token's person and nobody else's, refused
  tokens with and without a cookie, the token over the cookie, other schemes, disabled and deleted people, read and
  write, the instance's routes (`requireAdmin` at the module), a token's end as stored and read (at the module), `GET /api/me/token`, last use, `AUTH=none` and `header`; a walk of the Express app's
  routes against the allowlist, other letters, a trailing slash, encodings and traversal; making one (shown once, never
  listed, never kept for an `Idempotency-Key`, its name, scope and end checked, re-authentication, 10 at most),
  listing and revoking (only one's own)),
  `api-tokens-cli.test.ts` (the command line's `api-token`, `api-tokens`, `revoke-token` on the file the server has
  open, their refusals and usage),
  `links.test.ts` (making and checking links: lifetimes, a reset or sign-in link replacing the one before,
  the maker an admin),
  `redeem.test.ts` (at the module: using a link of each kind once, unknown, used, expired, two at once; the setup
  closed, before and as it is used; the invited person, their role and start; a reset ending every session and
  revoking every API token, with a password or a passkey; each way in stored, a username or a way in taken), `ways-in.test.ts` (at the module: re-authentication
  before adding a way in and at a flow's finish, adding a passkey or a login, removing one, never the last, what counts
  as one; a non-UUID id and two removals at once on every database; the routes keep one case per answer),
  `people.test.ts` (every `/api/admin` route refused to a
  member, the list, invites, reset links, roles and the last admin, disabling and deleting (sessions ended and API tokens
  deleted at once), one change at a time),
  `invite.test.ts` (an invite and a reset link used with a password, the fields first, the answers to a link that
  doesn't work; signing in disabled or deleted), `account.test.ts` (the name,
  deleting one's own account), `oidc.test.ts` (against a small provider of the tests, `fake-oidc.ts`: the flow's
  parameters and cookie, invited only, invites and the setup link with the provider, state, nonce, issuer, audience,
  expiry, a foreign key, replays, linking and the last way in, `PASSWORD_LOGIN=false`, a provider down),
  `header.test.ts` (untrusted peers and forged `X-Forwarded-For`, new names, e-mail-shaped names, taking over the first
  admin, `AUTH_ADMINS` and the last admin, disabled and deleted, the routes that are off, CSRF), `purge.test.ts` (on every database: only after the 30 days, every row of theirs and
  nobody else's), `passkeys.test.ts` (with a software authenticator of the tests, `fake-authenticator.ts`: the options
  and cookie, every flow and intent, refused answers and what the log says of them, the counter, a page of someone
  else, synced passkeys, disabled and deleted, invites, setup and reset links, the list, another RP ID, passkeys off,
  the rate limit), `switch.test.ts` (who is on the device, switching, lock, the PIN: format, counted before checked,
  six wrong at once, the fifth ending the session, never logged, never a way in; signing out another; the routes off
  with `AUTH=header` and `none`), `limits.test.ts` (also: a username in the body of a
  signed-in person's route counts nothing of its own). `server/admin-data.test.ts`: an admin's answers and export hold only their own rows;
  `server/setup/people.test.ts`: the first run's steps per person and per instance, starter content per person. The other
  tests run with `AUTH=none` (`appWithoutLogin`, `server/testing/test-databases.ts`) or a signed-in person
  (`signedInCookie`); `server/isolation.test.ts` signs A and B in through `POST /api/auth/login` (and once, on SQLite,
as two names of a proxy with `AUTH=header`).

## The app

**Pages outside the app** (`client/app/Root.tsx`, `client/accounts/signin/`): while nobody is signed in on the device, every address
shows the sign-in page; once signed in, the page of that address opens. It is shown in the device's last language and
theme, offers what `GET /api/auth/config` lists (a password form; "Sign in with <OIDC_NAME>" below it, off with a
note while the provider can't be reached, and alone with `PASSWORD_LOGIN=false`; "Sign in with a passkey" likewise,
where passkeys work (`passkeysHere`: on, the browser has WebAuthn, and the page is at `PUBLIC_URL`'s origin; else a
note where they work); a cancelled passkey is a calm "Cancelled.", not an error; the message of a `?oidc=` the
callback sent, taken out of the address once shown), and says
when there is no connection (instead of a failed sign-in; it tries again when the browser is back online), when the
server isn't set up yet (`setupPending`: a note on the setup link, the form stays for others), when password sign-in is
off (no form), and the server's refusals (wrong password, too many tries, a disabled or deleted account). No "forgot
password": a hint to ask the admin for a reset link. `/setup/admin?token=…`, `/login/link?token=…`, `/invite?token=…`
and `/reset?token=…` are the links' pages, whoever is signed in. The invite page asks `GET /api/auth/invite` (it says
whether the invite is an admin's), then a username, a name to show and a new password twice, and signs the new person
in: the app then opens their own first run. The reset page shows whose account it is (`GET /api/auth/reset`), asks a new
password twice and signs them in. Both say why a link doesn't work and that each works once (7 days, 24 hours). the setup page fills in the admin (`GET /api/auth/setup`), asks a name to
show and a new password twice (compared on the device, the rest checked by the server, a refused field leaves the link
working) and signs them in; the link page sends the token once when it opens (`POST /api/auth/link`), then offers to
set a password with no current one ("Not now" opens the app). A link that doesn't work says why and how to get a new
one. The invite and setup pages have "Sign up with …" and "Set up with …" when OIDC is set up (without the password
form with `PASSWORD_LOGIN=false`). With `AUTH=header` there is no form: "Not signed in", the proxy didn't say who
(signed out there, or the app opened past it), with Try again; a disabled or deleted account shows the server's reason.
`accounts/account.ts` holds who is signed in: at start the person of the last start at once (so the app opens offline),
then `GET /api/me`.

**More** (with `AUTH=accounts` or `header`): the person on top ("Signed in as", display name, username, Admin), opening
**More → Account** (`client/accounts/AccountPage.tsx`), every person's: the name to show (`PUT /api/me`, shown at once on More),
a new password (current, new, new again; the current may stay empty, the server decides; then how many other devices
were signed out), the signed-in devices (`GET /api/auth/sessions`: browser and system from the User-Agent,
`client/common/user-agent.ts`; last used; this device marked; another one signed out with `DELETE /api/auth/sessions/:id`),
**Linked sign-ins** with OIDC (`GET /api/auth/identities`: the e-mail address or "<name> login", when linked; Link my
<name> login, which goes to the provider and back to `?oidc=linked` or what went wrong; Unlink, not on the last way
in), the downloads of one's data (as on More → Data), and **Delete my account** (the password where it is a way in,
asked once more; then as signing out: the person's data on the device deleted, the sign-in page). Without password
sign-in there is no password card; with `AUTH=header` neither password, linked sign-ins nor devices, and instead of
**Sign out** (at the bottom of More) a line: the proxy signs you out. **Passkeys** (where they work): the list (name,
added, last used, "synced"), Rename, Remove (asked first; off with a note on the last way in), and Add (named after
the browser; the device's own "already has a passkey for you" said as such). More than 15 minutes after signing in,
adding and linking ask "Your password" of someone who has one, once the server wants it, and offer **Sign in again** (a
passkey or the provider: `SignInAgain.tsx`) to someone who hasn't, when the server answers `reauth`. Setting a first
password offers signing in again too (changing one asks the current password in the form itself). **PIN for switching**: set or
change (twice, 4 to 6 digits), remove; it says what it protects and what not (The switcher). The invite, setup and
reset pages have "Sign up with a passkey", "Set up with a passkey" and "Use a passkey instead" (the names checked
first; alone with password sign-in off); the sign-in link's page "Add a passkey".

**More → Users** (`client/accounts/UsersPage.tsx`, an admin's; at its address a member sees More): **Invite someone** (member or
admin, for whom; the link shown once with Copy, then gone), **Open invites** (role, for whom, until when, by whom;
Withdraw), and **People** (name, username, You, Admin, Disabled or Deleted with the day its data goes; joined, last
signed in). Per person, by state: Make admin / Make member, Reset link (shown once under them), Disable, Delete; a
disabled one Enable; a deleted one Undo delete; one's own row only the role. Disabling, deleting and a role change are
asked first. The server's refusal (the last admin) shows under the person. More than 15 minutes after signing in,
making an invite or a reset link asks "Your password" (someone with one) or offers "Sign in again", then makes it. With `AUTH=header` there is no inviting,
no role change and no reset link (the proxy and `AUTH_ADMINS` decide those). More → Data shows a member the food country
and the food data, but only an admin changes the country or starts the import.

**On the device**, each person's data is kept apart, under their user id (`client/common/person.ts`,
`client/offline/person-data.ts`):

| What | Before sign-in | Now | The device's own |
|---|---|---|---|
| Who the app is for | (one person) | localStorage `person` (their `Me`; none while nobody is signed in) | yes |
| Units | localStorage `units` | `person:<id>:units` | |
| Language | `language` | `person:<id>:language` | `language`: the last chosen on the device, for the sign-in page |
| Theme | `theme` | `person:<id>:theme` | `theme`: as the language |
| The rest timer's setting, the rest under way | – | `person:<id>:rest-timer`, `person:<id>:rest` | |
| The Monday check-in closed | `check-in-dismissed` | `person:<id>:check-in-dismissed` | |
| The server's version last seen | `appVersion` | `appVersion` | yes (not a person's) |
| The offline queue, temporary ids, saved foods and suggestions | IndexedDB `training-offline` | IndexedDB `pumpernickel-offline-<id>` | |
| Saved API answers | Cache `api` | Cache `api-<id>` | |

- Every request of a person's page and offline queue says whose data it is for, `X-Pumpernickel-Person: <id>` (also
  the ONT upload and the barcode lookup, which use `fetch` directly). The server answers 401 when someone else is the
  device's active person (above), and the service worker keeps the answer in that person's cache and answers only from
  it; a request without the header (nobody signed in, `GET /api/me`, signing in) goes to the network only, and
  `/api/me` and `/api/auth/*` are never kept.
- **A 401** of any request made for the person: the app asks `GET /api/me` again (without the header). Nobody signed
  in: the sign-in page, saying they were signed out, the username filled in. Their saved API answers (cache
  `api-<id>`) and saved foods (the offline database's `data`) are deleted from the device, so whoever uses a shared
  device next doesn't find them after a session ended elsewhere (signed out everywhere, a new password, the account
  disabled); their queue (and its temporary ids) and their own settings stay, and the queue waits (a write refused
  with 401 is kept, not shown as refused). It is sent when they sign in again,
  and only then: someone else signing in gets their own database, settings and cache, and never sees or sends the
  first one's. Someone else signed in on the device meanwhile (another tab): the page shows that person's data. A
  change the server refuses as another site's (a proxy changing the address, CSRF above) shows a message about the
  proxy settings, not the sign-in page.
- **Signing out** (More → Sign out): the queue is sent first if it can be; then the app asks, and with changes still
  not sent says how many and that they are lost ("Sign out anyway"). `POST /api/auth/logout` (needs a connection:
  offline it says so and deletes nothing), then the person's data on the device is deleted: their IndexedDB database
  (queue included), cache `api-<id>` and `person:<id>:*` keys. Nobody is signed in then; the device's `language`,
  `theme` and `appVersion` stay.
- **From before sign-in**: at the first start of this version the unprefixed settings are put aside
  (`legacy-settings`; `units` and `check-in-dismissed` removed, `language` and `theme` stay as the device's; the
  marker `storage` = `per-person`). The **oldest account** (`Me.first`: the one the migration to accounts gave every
  row, kept by id in `device_data_owner`; removed, nobody inherits it) gets them when it signs in on the device, the database `training-offline` (copied into theirs, then deleted:
  waiting changes included) and the cache `api` (likewise): the app had one person, that account now. A waiting change
  the app of before kept as refused is waiting again, and is sent: that app is still the one running when the server
  has been updated, sends its queue, gets 401 "Please sign in." and knows that only as a refusal. Anyone else
  signing in first, another admin too, gets none of it (it waits for that account). The
  first start after the update needs a connection (nobody is known on the device yet). `AUTH=none` works the same,
  for the first person.
- Tests: `client/accounts/proof.test.tsx` (what is asked before adding a way in or making a link, for all cards),
  `client/accounts/account.test.tsx` (signing in, a session ending mid-way, someone else signing in, another tab, offline,
  AUTH=none, German), `client/accounts/signin/passkeys.test.tsx` (every page's passkey with the software authenticator in
  place of the browser's: signing in, up, set up, reset, adding and its password or "Sign in again", the list,
  another origin, no WebAuthn, German), `client/accounts/Switcher.test.tsx` (the switcher and chooser: switching with and
  without a PIN, wrong PINs and the lockout, lock, Add person and Cancel, signing out another, other tabs, no
  connection, nothing of one person shown or sent as the other's, also of answers and changes still on their way, a
  stale page of the person before), `client/accounts/UsersPage.test.tsx` (More → Users, also the password asked for a link), `client/accounts/signin/pages.test.tsx` (the setup, sign-in, invite and reset links; signing in disabled),
  `client/accounts/signin/oidc.test.tsx` (the provider's buttons on the sign-in, invite and setup pages, its answers, linking
  in More → Account, `PASSWORD_LOGIN=false`, German; with the tests' provider), `client/accounts/signin/header.test.tsx`
  (`AUTH=header` behind a stand-in proxy: More, Account, Users, not signed in, refused), `client/accounts/AccountPage.test.tsx`
  (More → Account: the name, the password, devices, downloads, deleting one's account; signing out with and without
  waiting changes), `client/offline/person-data.test.ts` (the move from
  before sign-in, people apart, a 401 in the queue, deleting a person's), `client/sw.test.ts` (a cache per person),
  against the real API in `AUTH=accounts` (`startAccountsTestApi`, `client/testing/test-api.ts`).
