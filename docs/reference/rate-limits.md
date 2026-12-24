# Rate limits

The server limits how many requests one client may make (`server/platform/rate-limit.ts`, with
[express-rate-limit](https://github.com/express-rate-limit/express-rate-limit)). It is on by default. It slows down
abuse and keeps one client from starving the others. Failed sign-ins have stricter groups of their own.

| Group | Routes | Per client |
|---|---|---|
| `general` | every request (API, pages, built files) except `/api/health` | 1,000 a minute |
| `ontImport` | `POST /api/import/ont` (dry run and import) | 10 in 15 minutes |
| `foodImport` | `POST /api/foods/import` (More → Data → rebuild; not the `GET` the page polls) | 5 an hour |
| `export` | `GET /api/export*` (JSON, training CSV, diary CSV) | 20 in 15 minutes |
| `live` | calls to other servers: `GET /api/foods/barcode/:code`, `/api/foods/search-other`, `/api/foods/ref/:id` (Open Food Facts), `POST /api/reminders/test` (ntfy); one count for all four | 30 a minute |
| `signIn` | failed tries of a password or a passkey: `POST /api/auth/login`, `POST /api/auth/passkeys/finish`, and the routes that ask a signed-in person's password (`POST /api/auth/password`, `POST /api/me/delete`, adding a passkey, linking a provider's login) only with a wrong password (a 403 `reauth`, a 403 because adding a way in or making a link was asked without the password, a 400, a 401 `person` or a passkey being added that fails is no guess and counts nothing); per address | 10 in 15 minutes |
| `signInName` | the same, per username tried (a name nobody has alike), from any address: `POST /api/auth/login`; not from a device the person of that name has signed in on (Known devices) | 10 in 15 minutes |
| `signInPerson` | the same for the routes of a signed-in person, per person (a username in the body counts for nothing there); on an admin's reset link and invite only a wrong password counts, and only here (not per address) | 10 in 15 minutes |

- **Why these numbers** (measured in the client tests, counting the requests against the real API): opening the app
  makes 8 API requests, plus about 60 for the built files on a first visit (the service worker caches the shell);
  switching pages 4–8; typing a food name slowly 2 per key (the search and the combos); the offline queue sends its
  changes back to back, one request each (200 in under a second on a laptop), then the pages reload (about 10). The
  general limit is about 10 times a busy minute (~100: opening the app, a few pages, a food search) and lets a queue
  of several hundred changes go out at once. An ONT import is 2 uploads (dry run, import) of up to 64 MB each; an
  export or a rebuild is a click. The Open Food Facts calls also keep OFF's own limits for the whole server
  (`server/food-data/live.ts`: 60 products, 8 searches a minute). The other tests run with these limits (`createApp`'s
  default); they also pass with half of each.
- Each group counts on its own; a request to a stricter route counts in `general` too. Counts are kept in memory
  (a restart resets them); a window starts with a client's first request in it.
- **API tokens**: a token's request that is refused (API tokens: a refused token's 401, a read token's change or a
  route a token doesn't reach, 403) counts in `general` only, not in `ontImport`, `foodImport`, `export` or `live`, so
  a program's requests that do nothing never use up its person's count there and lock their own browser out (the
  stricter groups' `skip`, `tokenRefuses` in `server/auth/api-tokens.ts`, which `tokenScope` decides by too). A
  token's request to a route it does reach counts as its person's (`GET /api/foods/ref/:id` in `live`).
- **Headers**: every counted answer has `RateLimit` and `RateLimit-Policy` (IETF draft 8, each group by name, e.g.
  `RateLimit: "general"; r=998; t=59, "export"; r=19; t=899`); no `X-RateLimit-*`. Over the limit: HTTP 429 with
  `Retry-After` (seconds); for `/api/*` the body is `{ error }` in the request's language like other errors ("Too many
  requests. Try again in a minute." / "Zu viele Anfragen. …", `shared/i18n/`), for pages plain text.
- **`/api/health`** is not limited: the container's healthcheck asks it from 127.0.0.1, which can be everyone's
  address (a proxy in the container's network), and its answer costs no more than a 429.
- **The app with a 429**: a queued change is never refused for it. It stays queued and the queue waits for
  `Retry-After` (at most 5 minutes; else the `RateLimit` reset, else a minute), then goes on in order
  (`client/offline/queue.ts`); a change sent straight away is queued the same way. A read shows the saved data if
  there is any (the service worker's copy or this session's answer, "Offline — showing saved data"), else the
  server's message. Other writes (foods, plan, …), the barcode lookup and the ONT upload show the server's message.
- **Failed sign-ins**: `signIn`, `signInName` and `signInPerson` count only answers of 400 and above (express-rate-limit's
  `skipSuccessfulRequests`), so a right password never uses one up. Over either, the sign-in is refused (429, "Too many
  failed sign-ins. Try again in 15 minutes.") even with the right password, until the window ends. The answers to a
  name nobody has and to someone's are the same, counts included. 10 in 15 minutes leaves 960 guesses a day per address
  and per name. A household behind one address shares the `signIn` count: one person typing wrong 10 times locks the
  others out for up to 15 minutes.
- **Known devices** (`server/auth/known-devices.ts`, table `known_devices`): a device the person of the username has
  signed in on before is neither counted nor refused by `signInName` (the address's `signIn` still holds), so wrong
  passwords for someone's name from elsewhere never lock them out of their own phone. The right password alone never
  passes a limit (that would tell a guess that is right). Known is a device whose cookie `pn_known` (`HttpOnly;
  SameSite=Strict; Path=/api/auth/login`, a year, `Secure` as `pn_device`) holds a token the server made at a sign-in
  there that worked (any way of signing in), for that person: the table keeps its SHA-256 per person (`token_hash`,
  `user_id` ON DELETE CASCADE, `created_at`, `last_sign_in_at`; unique per token and person). Every sign-in gives the
  device a new token (the rows of the one before move to it): a token the client chose, or one another device knows,
  is never kept, and a token nobody signed in with is nobody's. A row goes a year after the person last signed in
  there (pruned with the sessions). Signing out leaves it.
- **Who a client is**: the signed-in person (`person:<id>`), by a session or an API token alike, wherever the requests
  come from; else (not signed in, a refused token, `AUTH=none`) its IP address (IPv6: its /56 network) as Express sees
  it. Behind a reverse proxy that is the proxy's address, so **all clients share one count**: fine for one person, but
  set `TRUST_PROXY` when others can reach the app. It is passed to Express's `trust proxy` and says which `X-Forwarded-For` entries to believe: `1` (the
  number of proxies in front, usually 1), or the proxies' addresses, subnets and Express's keywords (`loopback`,
  `linklocal`, `uniquelocal`), comma-separated; `false` or unset: none (the default). Set it only when every request
  comes through the proxy: one that reaches the app directly could name its own address. `true` believes all of them,
  so a client can make up its own address: the server warns at start, prefer a number or the addresses. A value
  Express can't read stops the start with a message. express-rate-limit's own checks of `trust proxy`,
  `X-Forwarded-For` and `Forwarded` are switched off on purpose (they would log the shared count behind a proxy,
  which is intended without `TRUST_PROXY`).
- **`RATE_LIMIT`**: unset or `on` → the limits above; `off` → none, failed sign-ins included (the server says so at
  start); a number above 0 →
  every limit times it (`2` for twice as many, e.g. a household behind one address). A typo stops the start.
- Tests: `server/platform/rate-limit.test.ts` (headers, 429 and its language, pages, `/api/health`, the stricter groups with
  the real numbers, clients behind a proxy, `RATE_LIMIT`, `TRUST_PROXY`); `server/auth/limits.test.ts` (failed
  sign-ins, per person after signing in, an API token's refused requests); `client/offline/queue.test.ts` (a 429 keeps
  changes queued and they go out after `Retry-After`; reads); `client/offline/http.test.ts`; `client/sw.test.ts`.
  `createApp(orm, foods, { rateLimit: { rules, scale } })` takes other numbers for a test.
