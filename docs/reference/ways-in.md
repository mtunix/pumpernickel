# Ways to sign in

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
