<img src="client/public/icons/icon.svg" alt="" width="96" align="right">

# Pumpernickel

[![CI](https://github.com/mtunix/pumpernickel/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/mtunix/pumpernickel/actions/workflows/ci.yml)

A self-hosted training log and nutrition tracker for one person, as an installable web app (PWA).

*Pumpernickel* is a German rye bread, and *pumpen* is German gym slang for lifting. It sums up the app: training and
food.

## What it does

**Training**

- A weekly plan of exercises and muscle groups, with plans that change over time (a plan runs from its start date
  until the next one begins).
- Log sets as you go: reps, seconds, added weight, or just the set. It shows last time's sets, suggests the next
  step up, and has an easier variation for when a set fails, a hang/rest timer, records and milestones.
- Weekly sets per muscle group against an 8–12 set target, and a History view with the progress of each exercise.

**Nutrition**

- A food diary with meals, your own foods, recipes, combos, quick add from macros and barcode scanning.
- Daily energy and macro targets from your profile (BMR × activity level, plus part of your logged training and
  activities), with optional adaptive TDEE suggestions from your weigh-ins.
- Weight as a 7-day average and trend, waist measurements, goal weight, supplements (with a model for creatine water
  weight) and a weekly check-in.
- A local food database built from Open Food Facts for your country, plus generic foods from BLS (Germany) or USDA
  FoodData Central (US, UK, IE, CA, AU, NZ).

**Everything else**

- Works offline: changes are queued on the phone and sent once the server is back.
- English (UK/US) and German, metric or imperial units, two colour themes (Pumpernickel and Rye Field), light and
  dark mode.
- Optional push reminders through [ntfy](https://ntfy.sh) ("no weigh-in by 10:00", "nothing logged by 20:00").
- Import from OpenNutriTracker. Export as JSON and CSV.
- A first-run setup with starter plans (full body, upper/lower, bodyweight at home, climber) and an exercise library.

You can use the training part, the nutrition part, or both.

## Run it

You need Docker with Compose. On first start the app downloads and builds its food database: about 1.5 GB of
downloads and up to 10 minutes, depending on the country. The app works while that runs.

The ready-made image is `ghcr.io/mtunix/pumpernickel`, for amd64 and arm64 (e.g. a Raspberry Pi). The compose
file uses it:

```sh
git clone https://github.com/mtunix/pumpernickel.git
cd pumpernickel
mkdir -p data && sudo chown 1000:1000 data   # the container runs as uid 1000
docker compose up -d                         # pulls the newest release
```

Then open http://localhost:3000 and follow the setup. To install it on a phone it must be served over HTTPS (see
Security). More → About shows the version you run.

The image tags:

| Tag | |
|---|---|
| `:latest` | The release tagged last. |
| `:X.Y.Z`, `:X.Y`, `:X` | A release, or the newest release of that minor or major version, to pin one. |
| `:edge` | The newest commit on `master`, not released yet. |

To pin a version, set `image: ghcr.io/mtunix/pumpernickel:0.1` (for example) in `docker-compose.override.yml` (below).

Without Compose, mount a folder at `/data` (owned by uid 1000) and set the settings below with `-e`:

```sh
docker run -d --name pumpernickel --restart unless-stopped -p 127.0.0.1:3000:3000 \
  -v "$PWD/data:/data" -e TZ=Europe/Berlin ghcr.io/mtunix/pumpernickel:latest
```

To build it from source instead, run `docker compose up -d --build` in the checkout. The build runs the tests and the
type check. The image it builds gets the same name as the published one, so a later `docker compose pull` replaces it.

Put changes for your own host (port, data path, networks) in a `docker-compose.override.yml` next to
`docker-compose.yml`. Compose reads it automatically and git ignores it. Example:

```yaml
services:
  pumpernickel:
    ports: !override
      - "127.0.0.1:8080:3000"
    volumes:
      - /srv/pumpernickel:/data
```

To update: `docker compose pull && docker compose up -d`, or `git pull && docker compose up -d --build` when you
build from source. The database schema is updated on start.

**Upgrading from 0.1.x**: newer versions manage the database with migrations. On the first start, an older
`training.db` is adopted automatically: its tables are brought to the new shape, with all your data, in one step that
either completes or leaves the file unchanged. Back up `training.db` before that first start (see Data and backups).

### Configuration

Environment variables of the `pumpernickel` service:

| Variable | Default | |
|---|---|---|
| `DB_PATH` | `/data/training.db` in the image, `data/training.db` with `npm start` | Your data (SQLite), unless `DATABASE_URL` is set. |
| `DATABASE_URL` | none | Where your data is instead: `postgres://user:password@host:5432/database` for PostgreSQL, or `sqlite:///absolute/path.db`. See Database. |
| `FOODS_DB_PATH` | `foods.db` next to `DB_PATH` | Food reference data, rebuilt by the app. |
| `FOOD_COUNTRY` | `DE` | Food country until one is picked in the app (More → Data). ISO 3166-1 alpha-2 code. |
| `FOOD_IMPORT` | `auto` | `auto`: build the food database at first start, after a country change and monthly. `manual`: only when started in the app. `off`: never (command line only). |
| `TZ` | UTC | Time zone, used by the reminders. |
| `NTFY_URL` | none | Default ntfy server for reminders (they are off until switched on in the app). |
| `NTFY_TOKEN` | none | Token, if the ntfy topic needs one. |
| `APP_URL` | none | Address opened when a reminder is tapped. |
| `PORT` | `3000` | Port inside the container. |
| `TRUST_PROXY` | not trusted | The reverse proxy in front, so the rate limits count each client on its own: `1` for one proxy (the number of proxies), or their addresses or subnets. Without it, everyone behind the proxy counts as one client. That is fine for one person; set it when others can reach the app. |
| `RATE_LIMIT` | on | `off`, or a number every rate limit is multiplied by (`2` allows twice as many requests). |

Memory: about 105 MB at rest, plus about 400 MB while the food import runs (it runs in a child process at low
priority). The compose file sets `mem_limit: 768m`.

### Database

By default your data is in one SQLite file, `training.db` (`DB_PATH`). That needs nothing else and suits one person.

The app can use PostgreSQL instead: set `DATABASE_URL`. The app creates its tables on first start and updates them
on later starts. A new database starts empty: the data in a SQLite file does not move over by itself. An example
`docker-compose.override.yml` with a PostgreSQL container next to the app:

```yaml
services:
  pumpernickel:
    environment:
      - DATABASE_URL=postgres://pumpernickel:change-me@postgres:5432/pumpernickel
    depends_on:
      postgres:
        condition: service_healthy
  postgres:
    image: postgres:18
    restart: unless-stopped
    environment:
      - POSTGRES_USER=pumpernickel
      - POSTGRES_PASSWORD=change-me
      - POSTGRES_DB=pumpernickel
    volumes:
      - pgdata:/var/lib/postgresql
    healthcheck:
      test: ["CMD", "pg_isready", "-U", "pumpernickel", "-d", "pumpernickel"]
      interval: 10s
      timeout: 5s
      retries: 5
volumes:
  pgdata:
```

`foods.db` stays a file in `/data` either way.

### Data and backups

Back up the database, which holds everything you entered:

- SQLite: copy `training.db` with SQLite's `.backup` command, or stop the container first and copy the file.
- PostgreSQL: `pg_dump`, e.g. `docker compose exec postgres pg_dump -U pumpernickel pumpernickel > backup.sql`.

`foods.db` and the `foods.db.*` work files don't need a backup: the app rebuilds them from the sources.
More → Data also exports everything as JSON or CSV.

### Security

Pumpernickel has **no login**: anyone who can reach it can read and change all its data. It is meant for one person
on a private network. The default compose file only listens on localhost. Reach it through a VPN (such as Tailscale
or WireGuard), or put a reverse proxy with authentication and HTTPS in front of it. Don't expose it to the internet
as it is.

The server limits how many requests one client may make, with stricter limits for imports, exports and lookups on
other servers (see [Rate limits](docs/reference.md#rate-limits)). That slows down abuse, but it is no login: a login
is not there yet. Behind a reverse proxy, set `TRUST_PROXY` so each client counts on its own.

## Develop

Requires Node.js 24.2 or newer; the image uses Node 26 (it runs the TypeScript server directly).

```sh
npm install
npm test               # all tests (Vitest)
npm run typecheck
npm run licenses:check # the npm packages the app ships have licences compatible with the AGPL
npm run migrations -- check  # the migrations match the code, for SQLite and PostgreSQL
npm run dev:server     # API on :3000 (database in data/training.db)
npm run dev:client     # UI on :5173, proxies /api to :3000
```

The server's tests run on SQLite. To run them on PostgreSQL too: `TEST_DATABASE_URL=pglite npx vitest run --project
server` (PostgreSQL in the test process, nothing to install), or a `postgres://` URL of a throwaway database.

The stack: React, Vite, Tailwind and shadcn/ui on the client; Express 5 and MikroORM on the server, on SQLite
(`node:sqlite`) or PostgreSQL; no native modules. [docs/reference.md](docs/reference.md) describes how the app
counts, every screen, the API, the food data pipeline, the database and where things are in the code.

### Themes

A colour theme is one file in `client/themes/`. To add one, copy `rye-field.theme.ts` to `<your-id>.theme.ts`, set
its `id` and `name` and change the colours; it then shows in More → Settings → Theme. `npm run typecheck` reports a
missing colour and `npm test` checks the contrast of every text on its background. See *Adding a theme* in
[docs/reference.md](docs/reference.md).

### Releases

The version is `version` in `package.json`. To release: bump it, commit, tag the commit `vX.Y.Z` (the same version)
and push the tag. CI then builds the images and the GitHub Release.

## Licence

Pumpernickel is free software under the [GNU Affero General Public License v3.0 or later](LICENSE)
(`AGPL-3.0-or-later`). If you run a changed version for other people, you must offer them its source. The app links
to it in More → About (`repository.url` in `package.json`).

The food and activity data keep their own licences and need credit:

- BLS 4.0 (Max Rubner-Institut, CC BY 4.0)
- USDA FoodData Central (public domain, CC0)
- Open Food Facts (ODbL). Each server downloads the database itself; it is not shipped with the app.
- The 2024 Adult Compendium of Physical Activities

[NOTICE.md](NOTICE.md) has the full attributions, what was changed and the third-party software.
