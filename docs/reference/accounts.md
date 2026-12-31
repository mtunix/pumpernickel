# Accounts and sign-in

People sign in with a username and password, a passkey, an OpenID Connect provider, or through a sign-in proxy
(`server/auth/`). Several people can be signed in on one device and switch between them ([Ways to sign in](ways-in.md), "The switcher").
The routes are in [Accounts API](accounts-api.md). `AUTH` chooses how the server knows who a request is for (README, "Configuration", has every setting):

- **`accounts`** (the default): the device's signed-in person, or a program's API token's ([API tokens](api-tokens.md)). Every
  `/api/*` route but the public ones below answers `401 { error: "Please sign in." }` without one. The pages and built
  files need no sign-in (the app shows its own sign-in page); the data behind them does.
- **`none`**: nobody signs in; every request is the first person's (the oldest admin, `firstUserId`), as before
  there was a login. The server warns at start. The sign-in routes answer 404, `GET /api/me` the first person.
- **`header`**: a proxy in front names the person in a header ([Ways to sign in](ways-in.md), "AUTH=header"). No session, no cookie of the app.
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
  active: "The switcher" in [Ways to sign in](ways-in.md)). A session ends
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
the switcher switched into that session: Re-authentication in [Ways to sign in](ways-in.md)). The
server's log says who used a link, never the token. Exit codes: 0, 1 (no such person, disabled, `AUTH=none`, no
SQLite file at `DB_PATH`: none is made), 2 (usage). The command line's
commands for API tokens are in [API tokens](api-tokens.md), those for the database (`backup`, `migrate-dry-run`, `row-counts`) under Database.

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
admin has a provider's login: it can be completed with the provider), nor for the last way in ([Ways to sign in](ways-in.md), "OIDC"), and deleting
one's account doesn't ask for it. It is allowed only with OIDC or passkeys (the command line's link is for
emergencies, not a way to sign in): without either the server refuses to start, and `ADMIN_PASSWORD` with it too.
Invites stay (accepted with the provider or a passkey). `signInMethods` (`server/auth/me.ts`) lists the ways in:
`password`, `oidc`, `passkey`.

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
address; a signed-in person's wrong passwords (Re-authentication in [Ways to sign in](ways-in.md)) per address and per person.

**Offline changes**: the offline queue's changes are replayed with the device's cookie. When the session ended in
between, they get 401 like any request: idempotency keys are per person and looked up after the sign-in check, so a
change is never replayed as someone else's.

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
change (twice, 4 to 6 digits), remove; it says what it protects and what not (The switcher in [Ways to sign in](ways-in.md)). The invite, setup and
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
  device's active person ([Accounts API](accounts-api.md), "Who a request is for"), and the service worker keeps the answer in that person's cache and answers only from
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
