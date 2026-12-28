# Offline

The app keeps working without a connection to the server (no network, VPN down, server restarting).

- **Service worker** (`client/sw.js`, hand-written, ~100 lines; the build fills in a version and the file lists via
  `sw-plugin.ts`, so no workbox). On install it caches the app shell: `index.html`, the JS/CSS bundles (every page's
  chunk, the German texts, the library's how-to texts and the exercise figure's worker too, so a page never opened before opens offline as well), fonts, icons, the manifest and
  the third-party licences (82 kB). The barcode reader (zxing chunk + 950 kB wasm) is cached the first time it is used and kept as long as a
  new build still uses the same file.
- **Each person's own**: with sign-in, everything below is kept per person on the device (the saved answers, the
  queue, the saved foods): see Accounts and sign-in, "The app".
- **Reading**: `GET /api/*` goes to the network first and the answer is saved; without a network (or no answer within
  6 s, or a 502/503/504 of the proxy while the app restarts, or a 429 of the rate limit, see Rate limits) the saved answer of that exact URL is used, so Today, Training and History show the data last seen. The page
  then shows "Offline — showing saved data".
  The saved answers keep up with the changes that can wait for a connection (`client/common/saved-copies.ts`): 2 s after
  the server has taken the last one, or at once when the app goes to the background, each saved answer it left behind is
  read again in the background, once: those it shows in, and those where only the server can work out what it does (the
  week's kcal in the energy of the other days of its week, last time on later Training days, creatine's water), which
  `offline/writes.ts` names with each change. So food logged offline on Today and sent while Training is open, or by the
  next start of the app, is there when the day is opened without a connection later. An answer that had to come from the
  phone is read again too, 30 s later and once the connection is back. That covers the days read since the app started
  and the changes' own days. The others wait until their page is opened: other days and lists over a time saved before,
  the week's kcal of other days after an entry or activity of one was changed or deleted (such a change names no day),
  what the day after a changed or deleted entry can copy (tapping it says that there is nothing),
  other pages than the one a plan entry, a food or the profile was changed on, and changes made on another device.
  Searches, exports and `/api/foods/*` are not saved.
  With no room left on the phone an answer isn't either, and the page still gets it.
  The page gives up on any
  read after 10 s (e.g. the food search with the server down) and uses what it has. A page or day never loaded on this
  phone says so (`NotLoaded`, with Try again: Today, Training, the nutrition and training history, the plan) instead of
  staying empty. The Training week is asked for by its Monday (`/api/weeks/<Monday>`), so moving between days of one
  week keeps it on screen.
- **Writing**: the common changes go through a queue (`client/offline/queue.ts`, kept in IndexedDB): logging food
  (food, reference food, quick add, combo), changing and deleting entries, day complete, weigh-ins, waist, sets/skips/
  swaps/details/boulders/note on Training, manual activities and training minutes. With nothing waiting and a connection they are
  sent at once, one after another; otherwise, or when the request fails for lack of a network (15 s timeout; a 502/503/504
  without the app's JSON, i.e. a reverse proxy while the container restarts, counts as that too; a 429 of the rate
  limit is queued too and sent after its `Retry-After`), they are queued and the app
  shows them right away: the pages lay the waiting changes over what they load. Each queueable change is defined once
  in `client/offline/writes.ts`: its url (one pattern, which its builder fills in and by which a queued one is
  recognised: a page names the change, `writes.sets(…)`, and sends it with `api.send`; `api.put`, `post` and `delete`
  refuse a queueable url), its label in the status bar and what it changes in each answer (entries,
  meal and day totals, eaten and kcal left, weigh-in, waist, activities, sets, the Training week's sets per muscle
  group, From training). What a set, extra, skip, swap or boulder does to the exercises of its day is told once, for the Training
  day, the week and the energy (`client/offline/training-overlay.ts`): so all three have one swapped in for two after another
  stand in for the last, as the server does. Where the server has
  the rule it is imported, not copied: activity kcal and the rounding (`shared/energy.ts`), which set details are kept
  (`shared/training/rules.ts`; a set's bands sorted, `shared/training/bands.ts`), what boulders do to a session (`shared/training/climbs.ts`), the Training week
  (`shared/training/week.ts`; `/api/weeks/:date` sends what it is counted from as `sources`: each exercise's muscle
  groups, how secondary ones count, and per day its sets planned and done, whether it is skipped and what it was swapped in for, so sets,
  skips and swaps made offline count), From training and Planned (`shared/activities/from-training.ts`; `/api/energy/:date`
  sends their inputs as `training`, with each exercise's plan entry of the day (one swapped in: what it takes over, `shared/training/instead.ts`) and whether the date is today, so sets
  and training minutes logged offline move kcal left too, and a planned session done offline leaves Planned), the day energy (`shared/day-energy.ts`: From training, Planned,
  the target, macros, nutrient limits, kcal left; see below) and the diary's
  (`shared/diary/rules.ts`: a changed amount or portion, quick adds, rounding, meal and day totals, the search of your
  foods and combos). The phone works from what the API sent (amounts and nutrients to 2 decimals), the server from
  what it stored, so an entry changed offline can be a rounding step off until it is synced.
  The energy is worked out again, never adjusted: the changes are laid over what a day's energy comes from (its manual
  activities, `training`, the diary's entries), and the server's own `dayEnergy` gives every number again. For that
  `/api/energy/:date` sends as `inputs` what its other fields lack: the profile's settings that count (`settings`) and
  the unrounded kcal of the manual activities (`manualKcal`, by id), as sums are of unrounded kcal. So with activities,
  sets, training minutes and food logged offline the target, macros and limits are those the server gives once synced,
  and what was eaten and kcal left too, up to a rounding step in what was eaten (the phone sums the entries as sent, to
  2 decimals). The shown day's own part of the weekly line moves with it; the other days' stay the server's. The 7-day
  weight stays as last loaded, also after a weigh-in made offline, and with it the target's base and deficit and the
  goal forecast: they need the whole weight log. Only before the first weigh-in the server knows of does one made offline
  on the day count: From training and Planned take their kcal from it, from the new one once it is changed, and have
  none again once it is removed; the target waits for the server. An energy saved on the phone by a version from before `inputs` has
  none: its activities, From training and Planned (where it holds `training`), eaten, kcal left and the day in the week still follow the changes,
  while its target, the kcal sums behind it, macros and limits stay as loaded until the day is read again online.
  "N changes waiting to sync" shows under the header. The
  queue is sent in order when the connection is back (the browser's `online` event, opening the app again, every
  30 s); the pages then reload.
  With nothing waiting they do too when what they show is saved data, so the banner goes and the day is the server's
  again (a form keeps what is typed, as after a sync).
  Can the phone's storage not be opened, the queue lasts as long as the page and each use tries again (one that never
  answers is waited for once, 3 s): the changes made meanwhile are saved then.
  One limit: a change saved before goes out only then, also over a newer one of the same thing sent meanwhile.
  Two tabs of the app share a person's saved queue: each adds its changes under numbers
  of its own (from the time), and a change both have read is stored once (see Idempotency).
  Other changes (foods, recipes, plan, skills, profile, …) need the connection and say so.
- **Refused changes**: when the server refuses a queued change (e.g. an activity for a day without a weight; a 429 of
  the rate limit is not a refusal), the
  queue stops there and shows "Not saved: …" with the server's message, **Retry** and **Discard change** (discarding
  a new entry also drops the queued changes to it). Later changes wait, so the order always holds.
- **Temporary ids**: an entry or activity created offline gets a negative id. It can be changed or deleted before it
  is synced; when its POST is answered, the real id is remembered (IndexedDB, 30 days) and later requests use it.
- **Idempotency**: every queued write carries an `Idempotency-Key` (a random UUID). The server
  (`server/platform/idempotency.ts`) stores the answer to each key (`idempotency_keys`: per person, key, method, path, status,
  body; kept 7 days, an hourly job forgets older ones) before sending it. The same key again gets the stored answer (header `Idempotent-Replay: true`) instead of
  running twice, so a POST resent after its answer was lost doesn't log the food twice. Only 2xx answers are kept: a
  refusal (4xx) changed nothing, so Retry after fixing its cause runs it again, and so does the next try after a 5xx; the same key on another route answers 422, one still running 409 (tried later). Keys are each person's own: another person's same key is a different key.
- **Searching offline**: your foods (own, copies, recipes) and combos are kept in IndexedDB, refreshed when the app
  starts, after syncing and when the add sheet opens (at most once a minute). Offline the add sheet searches them on
  the phone with the server's folding (`shared/food-data/normalize.ts` is shared: "musli" finds "Müsli") and order (most
  used first), and says the generic foods and products need a connection. Suggestions are the last ones loaded for
  that meal (else favourites and foods logged in the last 30 days); the search ranks by use only, not per meal. A barcode scan offline, or without an answer of the server in 10 s, finds your foods' barcodes only.
- **Updates after a deploy**: the browser checks `/sw.js` on every start (and the app every hour and whenever it comes
  back to the front). A new build has a new version, so a new worker installs in the background. If the app is open,
  "A new version of the app is ready — Reload" appears; otherwise the waiting version takes over on the next launch
  (the page reloads itself right away). Taking over reloads every open page of the app, so it doesn't by itself while
  another one is in view: that launch shows "Reload" too. Queued changes survive the reload. Old shell caches are deleted then.
- **HTTP caching** (`server/platform/client.ts`): `/assets/*` (Vite puts the content's hash in each name, so a new build has
  new names) is `Cache-Control: public, max-age=31536000, immutable`. Everything else keeps its name across builds and
  is `no-cache`, so the browser and any proxy ask again each time (a 304 with the ETag when unchanged): `index.html`
  (also as the answer to a page's address), `sw.js`, the manifest, the icons and `third-party-licenses.txt`. The
  service worker fetches the shell with `cache: 'reload'` (past the HTTP cache) anyway, and a deploy can't stick
  behind an old `index.html` or `sw.js`. A missing file (an old `/assets/*.js`) stays a 404 that is never kept for a year.
