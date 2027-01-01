# Accounts API

What the routes do is in [Accounts and sign-in](accounts.md), [Ways to sign in](ways-in.md) (Re-authentication too) and
[API tokens](api-tokens.md). Shapes as JSON; errors are `{ error }` in the request's language unless noted. `Me` is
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
| `GET /api/auth/oidc/callback` | `?code&state` or `?error` from the provider | 302 to the app ("OIDC" in [Ways to sign in](ways-in.md)); 404 no OIDC |
| `GET /api/auth/identities` | | 200 `[{ id, provider, email, createdAt, removable }]` (`provider`: `OIDC_NAME`; `removable`: not the last way in) |
| `DELETE /api/auth/identities/:id` | | 204; 404 none of the person's; 409 `lastWayIn`, `lastAdmin` |
| `GET /api/auth/sessions` | | 200 `[{ id, current, userAgent, method: "password" \| "link" \| "setup" \| "invite" \| "reset" \| "oidc" \| "passkey", signedInAt, lastUsedAt, endsAt }]`, the person's sessions on every device, last used first |
| `DELETE /api/auth/sessions/:id` | | 204 (the asking device's own: as signing out); 404 none of the person's |
| `GET /api/me/tokens` | | 200 `[{ id, name, scope: "read" \| "write", createdAt, lastUsedAt, expiresAt }]`, the person's API tokens that haven't ended, newest first (`lastUsedAt` null: never used; `expiresAt` null: until revoked); never a token; 404 `AUTH=none`, `header` (`reason: "proxy"`) |
| `POST /api/me/tokens` | `{ name, scope: "read" \| "write", expiresAt?, password? }` | 201 `{ id, name, scope, token, createdAt, expiresAt }` (`token` in this answer only; `expiresAt` in UTC); 400 the name (not 1 to 60 characters), scope (English), `expiresAt` not a time with its zone (English) or not after now; 401 `reason: "person"` from a page not the person's; 403 `reason: "reauth"` / wrong password (Re-authentication); 409 `reason: "too-many"` (10 already); 429 (wrong passwords, per address and per person); 404 `AUTH=none`, `header` |
| `DELETE /api/me/tokens/:id` | | 204, revoked; 404 none of the person's (another's alike); 404 `AUTH=none`, `header` |

## Admin routes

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

## Who a request is for

Every route behind the sign-in answers 401 `{ error: "Please sign in." }` without one, 401 `{ error, reason: "token" }`
with a refused API token; a change from another site 403 ("Other sites" in [Accounts and sign-in](accounts.md)). A request may say whose data it is for with
`X-Pumpernickel-Person: <user id>` (the app sends it with every request of a signed-in person's page and offline
queue): when someone else is the device's active person by now (signed in in another tab, or switched), it is answered 401 `{ error, reason: "person" }` instead, so a page or a queued
change of one person never reads or writes another's data. Without the header, the active person's answer as before.
The public routes that act for the signed-in person check it too: adding a passkey (start and
finish) and linking a provider's login need it, and refuse a request without it the same way (`server/auth/ways-in.ts`: the app
always sends it, so only an old version of a page or a script doesn't), as setting a first password and an admin's
reset link and invite do (behind the sign-in, so a header naming someone else is refused already); signing in again with the provider refuses
one that names someone else (`namesSomeoneElse`, `server/platform/request-em.ts`). Who sends no header
(sign-ins, `GET /api/me`, the switcher's routes) acts on what it names itself: `switch` and `logout` take a `userId`.

## Tests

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
