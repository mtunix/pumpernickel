# Without a server

`npm run build:standalone` builds a second app from the same code into `dist-standalone/`: files for any web server, for
someone who has none to run Pumpernickel on. The browser does the server's work and keeps the data; nothing is sent
anywhere but the questions to Open Food Facts. It is one person's, without signing in, as a server with `AUTH=none`.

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
  The tab with the database also looks once a minute for what tabs closed meanwhile left.
- **How such a change ends**: it is made; or refused, and a notice names it, with why (`client/app/LostChanges.tsx`: over the page, as it may come at any time and must move nothing); or it fails (no
  room left), and then it stays for the next try. It never goes over something newer: it is tried again before every new
  change, and once a later one is made it is given up, with the same notice. Two end without a word: a 401 (it was meant
  for the data before a restore) and the deletion of something that is gone.
- **A change and its key at once** (`transaction.ts`): all a change writes, its Idempotency-Key too, is one transaction,
  so a worker that ends halfway has done both or neither. A change refused or failed is undone whole. Before Open Food
  Facts is asked the transaction ends, and a new one begins after it (others write meanwhile). Old keys go once a
  minute as on the server, but only when the page asks for it (the call `forgetKeys`): it sends what closed tabs left
  first and names the keys of all changes that may still be sent. Those stay, however old they are or the clock says.
- **A write that fails** (mostly: no room left on the device) undoes its change, and the next request is answered. The
  person is told that it was not saved, and how to make room. SQLite's commit may report an error after its journal is
  gone, when the change is in the database for good: then its key is there, and it is answered as made.
  `failed-writes.test.ts` fails the writes of some usual changes, one at a time and all from there on (`EVERY_WRITE=1` tries
  each; else each of the commit's and a third of the others).
- **The worker's calls** (`calls.ts`): the page and the worker talk in typed calls, `request`, `close` and those of the
  backups; a new one is a line in `Calls` and a handler in `serve.ts`. The worker also says how far its start is
  (`loading`, `opening`, `updating`). `close` lets go of the database once what came before is answered; whatever comes
  after fails with a `ClosedError` and was not run. Any tab may make a call, and a call may be run twice (below), so a
  new one must bear that; its input goes to every open tab, so large bytes are better a `Blob`.
- **The worker's first file** (`worker.ts`) is imported by no other: what it shares with the files it loads is built into
  one of its own (`worker-parts`, `vite.config.ts`; `built-workers.test.ts` builds the app and looks). Safari on an iPhone
  runs a worker's first file a second time when another imports it (in the simulator at each of 9 starts). Two starts
  then want the one database, and when the second gives up, after 8 s, the page's requests fail.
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
- **A worker its page doesn't hear**: Firefox on Android holds back what a worker says to its page, and stops the page's timers,
  in every tab that isn't in front (`dom.suspend_inactive.enabled`), while the worker runs and the page still hears the other tabs. The app on the home screen beside the Firefox tab
  it was added from is that case. So the owner's page says that it has the database only once its worker has said that it runs,
  which it says at once, however long a call takes. When it isn't heard for 2 s and the page is hidden, the page ends the worker,
  lets go of the lock, and the tab that asks has the database after some 3 s. What the worker was doing is undone or
  known by its key, as when its tab is closed. A download of foods under way ends with it, and goes on in the next tab as after a crash.
- **An owner that says nothing** for 6 s while something waits for it (the whole page is asleep, or the worker of one in
  sight doesn't answer) is named: the page asks to go to that tab or to close it, and goes on by itself once it answers.
  No other tab can take the files from it.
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

- **Starting**: the page has the app's icon before any code runs, on the background every theme has, light or dark as the
  device is (its styles are in `index.html`, as the app's own may still be on their way). After 8 s it says that it is
  still loading, and to check the connection or update the browser: all that one too old for the app's code ever shows.
  Once the code runs, after half a second the very first
  start says that it takes a few seconds, with a bar; later ones show the app's frame at once, and a thin bar on top of
  it until the data is open (`Cover.tsx`).
- **On an iPhone or iPad, in Safari**, the setup's first step asks to add the app to the home screen before anything is
  entered: Safari deletes a site's data after seven days without a visit, an app on the home screen keeps it, and that
  app starts empty (`client/setup/HomeScreenFirst.tsx`). (WebKit: "after seven days of Safari use without user interaction
  on the site"; home screen apps are exempt, and their data is kept apart from Safari's.)
- **What would lose the data** is said once in the setup, on its last step, with the private window that forgets
  everything (`DoneStep.tsx`), and in full under More → Data: clearing the browser's data, deleting the app, losing the device. In
  Safari on an iPhone or iPad that page has the way to the home screen for someone with data already, in the order that
  takes it along: save a backup, add the app, restore there.
- **Keeping the data**: a browser may delete a site's data when the device runs out of room, unless it was asked to
  keep it (`navigator.storage.persist()`). After the first change that is saved the app asks by itself where the browser decides
  without a question to the person (Chromium, Safari; `keep-data.ts`). Firefox puts the question to them, so there only the
  button in More → Data asks. Nothing depends on the answer.
- **Data that is gone**: when the browser has deleted it and left localStorage, the app starts empty, but the person
  before is still noted there. The setup's first step then says that the data is no longer here, and that a backup
  brings it back (`client/setup/DataGone.tsx`). Where all of a site goes at once (Firefox, Safari, and a person who clears
  it) nothing is left to tell it by, and it is a first start.
- **More → Data** says where the data is, asks the browser to keep it and installs the app where the browser offers it. The
  setup's last step has that button too, as the browser's own banner is held back (`client/common/install.ts`).
- **The internet** is needed for what Open Food Facts is asked only, and that says so itself: out of reach, it names this
  device's connection first (a server's app can't know whose it is).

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
- **The storage is asked for first**, with a time limit of 3 s: a private window of Firefox or Safari has none, and in
  WebKit SQLite would wait for it for ever. A private window of Chromium has storage like any other, says nothing of it, and
  deletes everything when it is closed: the app starts there and can't tell.
- **A first start cut short** leaves fewer files than SQLite's pool needs, and SQLite only makes them when there are
  none. So each start makes those that are missing (`first-start.test.ts` ends a first start at each of them).
- **Opening is tried again** every 50 ms for 8 s, whatever the error: after a reload the worker before may hold the
  files a moment longer.
- **When it can't start**, a page says why: a part of the app didn't arrive (`notLoaded`: the worker, its code, SQLite or
  the client's; nobody has looked at the data then, so it says nothing of it), no storage here (a private window of Firefox or Safari, or a browser too
  old), the files held by another window for 8 s, or anything else (`Cover.tsx`); the console has the error.
  When the database opens but the first question of a first start fails (`GET /api/me`), the client says the same and
  offers to try again (`client/app/Root.tsx`): never an empty page.
- **The way out of the last** (`WayOut.tsx`): the page saves the database's file as it is, read without SQLite
  (`rescue.ts`), with its journal when a change was cut short. Only once that copy is saved does it offer to restore a
  backup, in a worker that opens the files without the app (`serveRescue`). That worker takes the lock of the tabs, and
  isn't started while another tab has it, as the app may well run there. There is no "start again with nothing"; below the restore, the
  page says how the browser does that for someone without a backup.

It needs Chrome 108, Firefox 114 or Safari 16.4.

## The foods

The reference foods come as food packs (Food data, "Food packs"), files beside the app in `foods/`. `standalone/foods/`
makes a `foods.db` of them on the device, and the features' code searches it as a server's: `same.test.ts` compares the
answers.

- **The food country** is that of the device's time zone ("Europe/Berlin": Germany, whatever the browser's language),
  until the person picks one. In a time zone of no food country it is the first of the browser's languages that has
  foods ("en-GB": the United Kingdom); with none of them the United States, whose generic foods have English names as
  the app then has, or Germany for a browser in German. It is guessed on the device (`suggested-country.ts`), at the
  first start only: no service is asked where an address is.
- **Its generic foods** (BLS or USDA) come without asking, at the first start with a connection; after that they are
  there offline. Their packs are among the files the service worker saves with the app (0.5 MB), so another country's come
  offline too. For a country with neither, the page says so.
- **Its products** come when the person says so, in the setup's food step or More → Data (`client/food-data/FoodPacks.tsx`),
  which name the size, the number of products and the room they take (520 bytes a product, measured). Cancel isn't
  where Download was, for a second tap. While they are neither here nor on their way, the setup's button to go on is
  "Go on without products", with what is missing then. A newer pack is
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
- **A page closed meanwhile**: what is downloaded is kept (Cache Storage, `pumpernickel-food-packs`) until its database is in use. A
  fill that was cut off goes on at the next start, three times at most if the app crashed each time; then, as after a download that was cut off, the
  page says so. Cancel throws the download away.
- **Files the browser deleted**, with the record of them still there: the database counts as none, not as an empty one. The generic
  foods are filled in anew, and the products offered again.
- **The routes**, which a server doesn't have: `GET /api/foods/packs` (`FoodPacksStatus` in `shared/food-data/packs.ts`),
  `POST` (fetch the products or their newer pack), `DELETE` (remove them) and `POST …/stop`. None waits for the work.
- **No part of a backup**, and left alone by a restore, with a fill under way (Backup and restore, "The foods").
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

## Backup and restore

The person's data is in one browser only, so a file of it is the one thing between them and losing it, and the way to
another device, another browser (on an iPhone, Safari and the app on the home screen share nothing), another web address
or a server.
`standalone/backup.ts` makes and reads the file; the pages reach it through `client/data/backup.ts`, as calls, so from
any tab.

**The file** (More → Data → Backup: `pumpernickel-2026-12-28.db`) is a `training.db` as a server has it: put in a
server's data folder under that name, it is its database. It isn't compressed for that. It is a copy as of one moment
between two requests, without the `idempotency_keys`, and says when it was made (`backed_up_at` in `instance_settings`).
A phone or tablet gets the share sheet when its browser shares such files (Safari does, Chrome on Android doesn't), else
it is a download. The date counts as the last backup once the file was handed over; the browser doesn't say whether a
download arrived.

**The foods** are not in the file, and the card says so: they are the site's, and downloaded again. A logged food is, as
it is copied into the diary. A restore leaves their databases alone, and a download or fill under way. The food country
is in the file. When it is another one than here, the page says before the restore what that does, the same as picking
another country: its generic foods come, the products of the one before go, and its own are offered in More → Data. A
file that names none (a server's that was never asked) keeps the one here.

**The reminder** on Today: with at least 7 days logged since the last backup, and that 30 days old or none made yet.
"Later" puts it off for 14 days on this device. Once the backup is made the card says so, until closed, and to check
that the file is there: whether a download arrived, no browser says. A date later than now counts as none: the clock was ahead
when it was noted.

**A restore** (More → Data, and "I have a backup" in the setup) takes such a file or a server's own `training.db`. It
shows what is in the file next to what is here, and asks before it replaces anything. In these steps:

1. The file is opened **in memory** and checked: a SQLite database, `integrity_check`, `foreign_key_check`, this app's
   tables, no migration this version doesn't know (refused: update the app first), exactly one person (refused with
   their number). A file from before the migrations is refused too: only a server adopts it. When the file says that it
   writes ahead (WAL), it is a server's, and the page adds that the newest entries may be missing if it was copied while
   the server ran, and that the server's backup command ([Database](database.md)) makes a whole one. That one says WAL
   too, so the page can't tell them apart.
2. Still in memory: the migrations it hasn't had are run, a server's sign-in is taken out (password hashes, sessions,
   tokens, passkeys, keys), the person gets a new id, it is checked again, and an app on it has to answer, the whole
   export included. Its tables and indexes must be those the migrations make, and it may have no trigger or view: one
   changed by hand could take entries later and not keep them. A server's files of every age pass (`backup.test.ts`).
3. SQLite's backup API copies it over the present database in **one transaction**. SQLite writes the pages it replaces to
   a journal first, and removing that journal is the switch.

Before step 3 it asks the browser for the room left (`navigator.storage.estimate()`, which counts the 130 to 480 MB a
country's products can take): the copy and its journal need the size of both databases, a few MB. With less the file is
refused, and the page says what takes the most.

Up to step 3 nothing in the browser's files is touched. In step 3 a write that fails (no room left) puts the old data
back; a closed tab or a power cut leaves the journal, from which the next start puts it back before anything reads the
file. There is one database file under one name throughout, so there are no leftovers to choose between.

Any tab may ask for a restore, and the tab with the database may be closed in the middle of it: the next one puts the
old data back as above and runs the restore again (Several tabs). Each restore has an id, which is the new id of the
file's person: one that was done after all is known by it and not done twice, which would take away what was entered
since.

`backup.test.ts` ends a restore at the writes it makes, each in four ways, and finds all of the old data or all of the
new (`EVERY_WRITE=1` tries each of the some 500; else a part of those that only write one page after the other).

**The new id** keeps what a page still holds of the old data out of the new: the client keeps everything under the
person's id and sends it with each request (`X-Pumpernickel-Person`), so changes that wait in IndexedDB, are noted by
`unanswered.ts` or are still typed are refused with a 401. A change that waits for Open Food Facts meanwhile fails on
its foreign key and is undone. The worker tells every tab after a restore, whichever asked for it, and each shows the
person there is now, as after a switch of accounts. Every page then deletes what the device kept of the person it showed
before, by their id. The id is noted in localStorage first (`people-before`), so a page closed too early leaves it to
the next start (`forget-before.ts`). Nothing is listed and deleted by the form of its name: other sites may share the
address, and with it the storage.

There is no "delete everything" in the app: the browser's own settings do it, for the whole address.

## Names

What a browser keeps belongs to the scheme and host, not the folder, and the app may share those with other sites (Publishing). So
**everything the app keeps or holds in the browser has a name that starts with `pumpernickel-`**, said once in `standalone/names.ts`:

- **localStorage**: through `storage` in `client/common/person.ts`, and nowhere else (`scripts/architecture.test.ts` checks it). It
  puts the name in front by itself, and `storage.keys()` answers the app's own keys, without it. No sessionStorage is used.
- **What the client names in both builds** (a cache): `ownName('api-…')` (`client/common/own-names.ts`). In a server's app that is the name
  as it is, as people have data under it. A name that says `pumpernickel-` in both (the IndexedDB databases, the accounts' channel) needs none.
- **`standalone/`'s own** (locks, channels, folders, SQLite's pools, caches): `` `${names}database` ``. SQLite's pool for
  `training.db` is `pumpernickel` alone, its folder `.pumpernickel`.
- **The service worker**: `OWN` in front of each cache.

Whatever lists or cleans up goes by that name too: the service worker deletes old `pumpernickel-shell-…` caches only, and asks only the app's own
pages whether one is in view. Nothing calls `localStorage.clear()` or deletes all of a kind. What a server's app moves from before there were
people (`moveLegacyData`) isn't looked for here, as those names (`api`, `training-offline`) could be anyone's.

`e2e/neighbours.spec.ts` lists all there is at the address after a first use, by kind, and fails for a name without the app's;
`client/common/own-names.test.ts` and `client/sw.test.ts` have another site's `theme`, `person` and `shell-…` beside the app. A new
kind of storage belongs in that list.

## The address

`--base /pumpernickel/` builds it for a folder of an address; without it, for the root. The client's addresses go through
`client/common/base.ts` (`fileUrl` for a file, `addressOf` and `pathOf` for a page), and the service worker and the
manifest follow. Two folders of one address share the browser's storage, and so the data.

## Publishing

The Site workflow (`.github/workflows/site.yml`) puts the newest release's app and the food packs on GitHub Pages. It is off
until the repository variable `SITE_URL` is set, so a fork publishes nothing by itself.

**The address is said once**, in `SITE_URL`, whole: `https://mtunix.github.io/pumpernickel/`. The build takes its folder from it
(`standalone/site-address.ts`; without it, the root, and `--base` still names a folder alone), and the workflow stops when GitHub
Pages is at another one. People read it in README.md.

**The choice** is the project's own GitHub Pages address, for now: it costs nothing and needs no domain. It shares its host, and so
the browser's storage, with the account's other sites. Their names can't clash with the app's (Names), but a script on one of them
(a third party's counter too) could read or change the data of a person who opens both, and they share the room the browser gives.
**A later move to another address starts empty**: the data stays with the old one, and each person has to save a backup there and
restore it at the new one. An address of its own (a domain, or another account: `github.io` is on the Public Suffix List, so two
accounts are strangers to a browser) would share nothing.

**When it runs** (each run builds the whole site, as Pages takes no parts):

| Started by | Foods | The app |
|---|---|---|
| a release (the last job of the Image workflow) | `keep`: the site's packs, copied and checked by their SHA-256 | the newest release |
| the 4th of each month (`foods.yml`) | `renew`: new packs, refused when a country lost its pack or over a fifth of its products | the newest release |
| by hand (Actions → Site → Run workflow) | `keep`, `renew` or `first` | the newest release |

- **The very first run** is by hand with `first`: new packs without a site to compare them with or copy from. Until it has
  passed, the other two fail and say so. Later `first` is for when a comparison refuses packs that are right all the same.
- **Only released code**: a release exists when CI passed on its commit, the journeys in the three browsers included, and
  the workflow takes none that the Image workflow didn't make. What is on `dev` or `master` alone never gets there.
- **The built site is tried** before it is published (`standalone/check-site.ts`): each pack is there with the size the
  list says, and in Chromium an address inside the app opens, New Zealand's products (the smallest pack in English) are
  downloaded, and foods are found without a connection. With an address in place of the folder it tries a site that is out there.
- **Always the newest release**, so a run of an older one that is started again, or waited behind a newer one's, doesn't bring
  an older app back: it couldn't open a database the newer one has brought up to date. Runs wait for each other, all of them.
- **To repeat a run**, start a new one by hand. GitHub's "Re-run" may fail, as Pages takes one built site per run and that
  is kept for a day.
- **A run that fails leaves the site as it is**: publishing is the last step, in a job of its own, and takes the whole site's
  place at once. A country whose pack is refused stops all of them.
- **A release that reads another format of packs** (`packFormat`) can't copy the site's: its run fails, and one by hand with
  `renew` publishes it.
- **Sixty quiet days**: GitHub then turns off a public repository's workflows that have a schedule, whole. That is why
  `foods.yml` is a file of its own: releases go on, and warn that it is off. The foods only grow older.

The limits it has to keep (GitHub's documentation, December 2026): a site of 1 GB (it has 149 MB, 143 of them packs), 100 GB a month
that people download, a soft limit (some 9,000 times Germany's products), 10 minutes for a deployment, 14 GB of disk on a runner (the
1.5 GB export is read as it comes and never kept). Runners are free for public repositories. GitHub logs the addresses (IP) of
visitors; what a person enters never leaves the browser.

**Another web server** takes the same files (`SITE_URL=https://… npm run build:standalone`, with the packs in `food-packs/`), and its
own upload in place of the job `publish`. Cloudflare Pages takes no file over 25 MiB, which France's and the USA's packs are.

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
and a download; the names beside another site's; no connection; two tabs, the one with the database closing,
or in the background with a worker that stands still; two versions; a backup saved and restored,
with a second tab, with the tab that has the database closed in the middle, and over a damaged database.

Playwright keeps every tab active, so what a browser does to one in the background never happens there. Hence some journeys run
in browsers as people have them, each a project of its own that `E2E_BROWSERS` has to name (`E2E_BROWSERS=android npm run
e2e:standalone -- --project android`), most by the browser's own driver (`e2e/webdriver.ts`):

- `firefox-background` (`*.firefox.spec.ts`): the Firefox that is installed, by geckodriver, with the setting that makes it
  treat a tab in the background as on Android; the journey first checks that it does.
- `android` (`*.android.spec.ts`): Firefox and Chrome for Android, on the device that `adb` knows. In CI that is an emulator,
  which `scripts/android-emulator.sh` starts with one version of Firefox. The setup runs in a second tab over the one with the
  database. In Firefox that one is truly behind; Chrome is run by Playwright, so its tabs all count as in front.
- `iphone` (`*.iphone.spec.ts`): Safari in Xcode's simulator, by safaridriver, on macOS only;
  `scripts/iphone-simulator.sh` starts one.

None shows a tab that Chrome has frozen, or the app opened from the home screen.

`standalone/testing/fake-browser.ts` is a browser with several tabs for the rest. The tests of the browser's files in Node
run SQLite's own code for them on files in memory (`testing/fake-opfs.ts`).
