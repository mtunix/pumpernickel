# How Pumpernickel works

The reference for contributors: what the app counts and how, every screen's behaviour, the API, the food data
pipeline and a map of the code. For installing and running it, see the [README](../README.md) and
[self-hosting.md](self-hosting.md).

One file per part, in this order:

- [How it counts](reference/how-it-counts.md): training: muscle groups and weekly sets, the training day, plans over
  time, holidays, progression and records.
- [Exercise figure](reference/figure.md): the anatomical figure that shows how each library exercise is done, what its
  movements keep to, and how to add one.
- [Screens](reference/screens.md): the bottom bar and More, units, language & format and themes.
- [First run](reference/first-run.md): a new database, the setup and the starter data.
- [Body & energy](reference/body-and-energy.md): the profile and its versions, weigh-ins, waist, the energy math and
  activities.
- [Supplements & creatine](reference/supplements.md): supplements, their intake, and creatine's water in the weight.
- [Nutrition history & weekly check-in](reference/nutrition-history.md): History's nutrition charts and Monday's
  check-in.
- [OpenNutriTracker import](reference/ont-import.md): importing an OpenNutriTracker export, its dry run and what it
  maps.
- [Food data](reference/food-data.md): `foods.db`, the food country, the BLS, USDA and Open Food Facts import and the
  search.
- [Diary](reference/diary.md): meals, your foods, entries, quick adds, recipes and combos, and their routes.
- [Barcode scanning](reference/barcode-scanning.md): the camera view, reading codes and looking them up.
- [Offline](reference/offline.md): the service worker, the queue of changes and the caching headers.
- [Without a server](reference/standalone.md): the app that runs in the browser alone: the worker in place of the
  server, its database, its address and its tests.
- [Reminders](reference/reminders.md): the ntfy push reminders.
- [Accounts and sign-in](reference/accounts.md): ways to sign in, roles, devices and sessions, API tokens, links,
  passkeys, the switcher, security headers, the API of signing in and the app's pages for it.
- [Rate limits](reference/rate-limits.md): how many requests a client may make, per group of routes.
- [Database](reference/database.md): `training.db` on SQLite or PostgreSQL, the ORM, migrations, backups, owners and
  the export.
- [Code](reference/code.md): a map of the code, folder by folder, and what runs through several (units, language,
  themes, the tests).
- [Develop](reference/develop.md): the commands, the tests and checks, screenshots, a throwaway instance, commit
  messages, deploys and releases.

To cite the spec (in a comment, a test, a commit or a brief), name the file and a heading or bold term in it:
`docs/reference/<file>.md, "<bold term or heading>"`, as in `docs/reference/accounts.md, "API tokens"`; more names
may follow (`, "<name>"`). `scripts/spec-citations.test.ts` checks that each file exists and has each name.
