# Without a server

`npm run build:standalone` builds a second app from the same code into `dist-standalone/`: files for any web server, for
someone who has none to run Pumpernickel on. The browser does the server's work and keeps the data; nothing is sent
anywhere but the questions to Open Food Facts. It is one person's, without signing in, as a server with `AUTH=none`.

It is under way: the backup and restore are not there yet.

## How it works

The page is the client as it is. Its requests go to a worker in place of a server, and the worker runs the features'
own server code on SQLite compiled to WebAssembly (`@sqlite.org/sqlite-wasm`), on a file in the browser's own storage
(OPFS). `standalone/` holds what this takes; it may import `server/`, `client/` and `shared/`, and nothing imports it
(`scripts/architecture.test.ts` checks it).

- **The transport** (`setTransport` in `client/offline/http.ts`): who answers the client's requests, `fetch()` unless
  the app's entry sets another. `standalone/main.tsx` sets the worker (`transport.ts`), which also gives every change an
  Idempotency-Key where the client gave none, so any change may be sent again. It is set as `inOrder`: the worker
  answers in the order it is asked, so the client sends a change without waiting for the answer to the one before. And
  as `onDevice`: the client then never counts as offline, whatever the browser says of the network, and queues nothing.
- **Changes on their way** (`unanswered.ts`): the worker ends with its page, and a server's request doesn't. So each
  change is noted in localStorage before it is sent and struck out once answered; what a closed page left is sent by
  the next start, before anything else, or by the tab that takes the database over, with the same Idempotency-Key. A
  note has its tab's name, and each tab holds a Web Lock of that name: what an open tab has under way is left to it.
- **A change and its key at once** (`transaction.ts`): all a change writes, its Idempotency-Key too, is one transaction,
  so a worker that ends halfway has done both or neither. A change refused or failed is undone whole. Before Open Food
  Facts is asked the transaction ends, and a new one begins after it (others write meanwhile). Old keys go once a
  minute as on the server, but not at the start itself: what is left from long ago is sent first.
- **The worker's calls** (`calls.ts`): the page and the worker talk in typed calls, `request` and `close`; a new one is
  a line in `Calls` and a handler in `serve.ts`. The worker also says how far its start is (`loading`, `opening`,
  `updating`). `close` lets go of the database once what came before is answered; whatever comes after fails with a
  `ClosedError` and was not run. Any tab may make a call, and a call may be run twice (below), so a new one must bear
  that; its input goes to every open tab, so large bytes are better a `Blob`.
- **The app in the worker** (`standaloneApp` in `app.ts`): the routes of `server/features.ts`, `GET /api/me` and
  `GET /api/health`, on the ORM it is given. It knows nothing of the browser, so the tests run it in Node. Any other
  route (signing in, tokens, people, the imports, the reminders) is a 404. `router.ts` stands in for Express.
- **One request at a time** (`turns.ts`): Node's AsyncLocalStorage says whose request is answered and in which
  transaction; browsers have none. A plain variable stands in for it, which is right only while one request is answered
  at a time and its code does one thing after another: requests wait for their turn, and the features' code has no
  `Promise.all` (`scripts/architecture.test.ts` checks it). Only while Open Food Facts is asked do others go first.
- **The constant** `standalone` (`client/common/standalone.ts`), true in this build: for a page that must differ. More →
  Data uses it to make its downloads itself (`client/data/download.ts`), as a link to the API would ask the web server.

## Several tabs

`standalone/tabs.ts`. The database's files can be open once. One tab, the owner, has the worker; the others send it their
calls over a BroadcastChannel. A Web Lock says who the owner is: every tab asks for it, one gets it, and the next one as
soon as that tab is gone.

- **Handing over**: a page that is left (`pagehide`) lets go of the database and the lock; the next owner opens it, says so,
  and every call without an answer is sent again, in its order. One shown again from the browser's memory (`pageshow`,
  persisted) asks for the lock again. It takes 0.3 to 1.5 s.
- **An owner that says nothing** for 6 s while something waits for it (a phone puts tabs in the background to sleep) is
  named: the page asks to go to that tab or to close it, and goes on by itself once it answers. A long call is no
  silence, as the owner's page answers, not its worker. No other tab can take the files from it.
- **Two versions at once**: an update loads every open tab anew (see [Offline](offline.md)), but one may miss it. Each
  build has a number, its commit's time; messages carry it, and builds don't answer each other. The tab that hears of
  a newer build lets go of the database and asks to be loaded anew, so the newer one can migrate it. And a build
  that finds migrations it doesn't know leaves the database alone (`database.ts`) and says the same.
- What every build must go on saying: `build` in each message, and `who`, to ask for the owner. The names of the lock and the
  channel stay too.

## What is not there

What only a server has is not shown (the constant `standalone`): signing in, the account, people and tokens, the
reminders (a server sends them), the food import (the food packs are in its place), and the import from OpenNutriTracker: its
zip is read with Node's files and zlib, so it would need a reader of its own first. The texts say nothing of a server.

## On the device

- **Starting**: the page has the app's icon before any code runs; after half a second the very first
  start says that it takes a few seconds, with a bar; later ones show the app's frame at once, and a thin bar on top of
  it until the data is open (`Cover.tsx`).
- **On an iPhone or iPad, in Safari**, the setup's first step asks to add the app to the home screen before anything is
  entered: Safari deletes a site's data after seven days without a visit, an app on the home screen keeps it, and that
  app starts empty (`client/setup/HomeScreenFirst.tsx`). Nowhere else, and not once there is data.
- **More → Data** says where the data is, asks the browser to keep it (`navigator.storage.persist()`, only by a tap: Firefox
  asks the person) and installs the app where the browser offers it. Nothing depends on the answer.
- **The internet** is needed for what Open Food Facts is asked only, and that says so itself.

## On a web server

Any that hands out files will do (`static-host.ts`): `404.html` is the page again, for an address inside the app
(`/more/foods`) until the service worker answers it. The page has its Content-Security-Policy in a `<meta>`: the app's own
code and WebAssembly, its own files, and Open Food Facts to connect to. It holds for the page; a worker takes its policy
from its file's headers, so a server that can send headers should send the same one with every file, and `frame-ancestors
'none'` with it.

## Opening the database

`standalone/open.ts` and `wasm-sqlite.ts`. The migrations are the server's own (`server/migrations/sqlite/`), and a
start does what a server's start does (`server/start.ts`).

- **Nothing deletes the database because it can't be opened** or brought up to date: what fails today may open tomorrow.
  SQLite's own opening of the browser's files deletes them all after a failure unless told `preserveOnInitFailure`.
- **The storage is asked for first**, with a time limit of 3 s: a private window has none, and in WebKit SQLite would
  wait for it for ever.
- **Opening is tried again** every 50 ms for 8 s, whatever the error: after a reload the worker before may hold the
  files a moment longer.
- **When it can't start**, a page says why: no storage here (a private window, or a browser too
  old), the files held by another window for 8 s, or anything else (`Cover.tsx`); the console has the error.

It needs Chrome 108, Firefox 114 or Safari 16.4.

## The foods

The reference foods come as food packs (Food data, "Food packs"), files beside the app in `foods/`. `standalone/foods/`
makes a `foods.db` of them on the device, and the features' code searches it as a server's: `same.test.ts` compares the
answers.

- **The food country** is the first of the browser's languages that has foods ("en-GB": the United Kingdom), until the
  person picks one.
- **Its generic foods** (BLS or USDA) come without asking, at the first start with a connection; after that they are
  there offline. Their packs are among the files the service worker saves with the app (0.5 MB), so another country's come
  offline too. For a country with neither, the page says so.
- **Its products** come when the person says so, in the setup's food step or More → Data (`client/food-data/FoodPacks.tsx`),
  which name the size, the number of products and the room they take (520 bytes a product, measured). A newer pack is
  offered, never fetched by itself; the site's list is read once an hour. The products can be removed, and picking
  another country removes them after asking.
- **A worker of its own** (`fill-worker.ts`, `fill.ts`) downloads and fills, started by the worker that answers, so
  requests never wait for it. Each database is a folder of its own in the browser's storage, `pumpernickel-foods/<id>`,
  with its own SQLite pool; the app's `training.db` isn't touched. The new database is made beside the one in use, and
  the answering worker changes to it between two requests (`packs.ts`): no reload, whichever tab asked.
- **Several tabs**: the tab that has the app's database has the foods and their work, and one fill runs at a time (a Web
  Lock, `pumpernickel-foods`). When it closes, the next owner takes the work up from what was downloaded.
- **Whatever goes wrong leaves the foods from before**: no connection, a file that is gone, a download cut off (nothing
  for 30 s) or not as the list says (size, SHA-256), no room left. The page says which, and the button tries again.
- **A page closed meanwhile**: what is downloaded is kept (Cache Storage, `food-packs`) until its database is in use. A
  fill that was cut off goes on at the next start, three times at most if the app crashed each time; then, as after a download that was cut off, the
  page says so. Cancel throws the download away.
- **The routes**, which a server doesn't have: `GET /api/foods/packs` (`FoodPacksStatus` in `shared/food-data/packs.ts`),
  `POST` (fetch the products or their newer pack), `DELETE` (remove them) and `POST …/stop`. None waits for the work.
- **No part of a backup**: the foods are the site's, and a logged food is copied into the diary, as on a server.
- **Looking foods up at Open Food Facts** works from the worker: its answers allow any site, and no header is sent that
  would make the browser ask first. The browser sends its own User-Agent.

Germany's 252,325 products take 29 s of processor time on a laptop (62 s before the names were bound straight into
SQLite's memory and the search index was built before the other indexes); a slow phone takes minutes.

`npm run build:standalone` copies the packs from `food-packs/` (or `FOOD_PACKS`), and `dev:standalone` serves them from
there; without them the app has no foods to offer. A site is published whole, so each build needs them:

```sh
# Once a month: new packs (the first time without --previous)
node scripts/food-packs.ts --out food-packs --previous https://<site>/foods/foods.json
# For a new version of the app: the packs in use, as they are
node scripts/food-packs.ts --out food-packs --copy https://<site>/foods/foods.json
```

The web server has to send the `.gz` files as they are, without `Content-Encoding`. The service worker saves none of the products' packs.

## The address

`--base /pumpernickel/` builds it for a folder of an address; without it, for the root. The client's addresses go through
`client/common/base.ts` (`fileUrl` for a file, `addressOf` and `pathOf` for a page), and the service worker and the
manifest follow. Two folders of one address share the browser's storage, and so the data.

## Commands and tests

```sh
npm run dev:standalone      # on :5174, with Vite's hot reload
npm run build:standalone    # to dist-standalone/ (-- --base /pumpernickel/ for a folder)
npm run preview:standalone  # serves the build
npm run e2e:standalone      # its journeys in Chromium, at the root and in a folder
E2E_BROWSERS=firefox,webkit npm run e2e:standalone  # and in these (WEBKIT_PATH: another copy of WebKit to run)
```

`standalone/same.test.ts` sends the same requests to the server (`AUTH=none`) and to the app without one, and expects the
same answers: status, body and the headers the client reads. It fails when a route of the features gets no request, so
a new route needs one there. `standalone/router.test.ts` does the same with small routes on Express and on the router.
The journeys (`standalone/e2e/`): the setup with the products of a small pack, a search among them, a set, a food, a reload
and a download; no connection; two tabs, the one with the database closing; two versions.
`standalone/testing/fake-browser.ts` is a browser with several tabs for the rest.
