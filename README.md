<img src="client/public/icons/icon.svg" alt="" width="96" align="right">

# Pumpernickel

[![CI](https://github.com/mtunix/pumpernickel/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/mtunix/pumpernickel/actions/workflows/ci.yml)

A training log and nutrition tracker, used as an app on your phone (an installable PWA that works offline). Use it by
yourself without setting anything up, or host it yourself, for you alone or for a household where everyone signs in to
their own data.

*Pumpernickel* is a German rye bread, and *pumpen* is German gym slang for lifting: training and food.

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/today.png" alt="Today: kcal left, protein, carbs and fat against the day's targets, supplements ticked off, the weight's 7-day average and trend"></td>
    <td width="33%"><img src="docs/screenshots/diary.png" alt="The day's meals: breakfast, lunch, dinner and snacks, each food with its amount, kcal and macros"></td>
    <td width="33%"><img src="docs/screenshots/training.png" alt="A training day: the next set with last time's numbers and a tip for the next step up, what is still to do and what is done"></td>
  </tr>
  <tr>
    <td align="center"><b>Today</b>: what's left to eat, supplements, weight</td>
    <td align="center"><b>Diary</b>: meals from your foods, recipes and combos</td>
    <td align="center"><b>Training</b>: log sets, with last time's to beat</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/nutrition.png" alt="Nutrition history: kcal per day against the target over four weeks, and weekly averages"></td>
    <td><img src="docs/screenshots/weight.png" alt="Weight history: weigh-ins and the 7-day average over 90 days, with the trend without creatine water"></td>
    <td><img src="docs/screenshots/training-history.png" alt="Training history: done sets per muscle group per week against the 8 to 12 set zone"></td>
  </tr>
  <tr>
    <td align="center"><b>Nutrition</b>: kcal per day, weekly averages</td>
    <td align="center"><b>Weight</b>: the trend behind the daily ups and downs</td>
    <td align="center"><b>Training history</b>: sets per muscle group a week</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/figure-machine.png" alt="Seated cable row: an anatomical figure at the machine, the back's muscles lit, and below it how it is done, the muscles and the equipment"></td>
    <td><img src="docs/screenshots/figure-barbell.png" alt="Barbell row: the figure bent over with the bar, the lats and upper back lit, and how it is done"></td>
    <td><img src="docs/screenshots/figure-bodyweight.png" alt="Dip: the figure between dip bars, the chest lit, and how it is done"></td>
  </tr>
  <tr>
    <td align="center" colspan="3"><b>Exercise library</b>: 257 exercises, each with an animated figure you can turn; tap a muscle for its name</td>
  </tr>
</table>

## What it does

- **Training**: a weekly plan (starter plans for a gym, home, calisthenics and climbing), sets logged as you go with last time's numbers and the next
  step up, a rest timer after each set, sets per muscle group each week, records and each exercise's progress, with a
  hint when it stalls. Resistance bands, holidays with a plan of their own, and boulders counted by your gym's colours.
- **Skills**: 29 goals from the first push-up and pull-up to the pistol squat, the muscle-up and the planche, in a tree
  that shows which builds on which. Follow one step by step: Training says when the next step is due, or better one back,
  and a tap puts it in your plan.
- **Exercise library**: 257 exercises with how they are done, the muscles they train and an animated anatomical figure,
  drawn on your device. When equipment is missing, swap an exercise for one that trains the same.
- **Nutrition**: a food diary with your own foods, recipes, combos, quick add and barcode scanning, on a local food
  database (Open Food Facts for your country, plus BLS or USDA generic foods). Daily kcal and macro targets from your
  profile and your training, with adaptive TDEE suggestions from your weigh-ins.
- **Body**: weight as a 7-day average and trend, waist, goal weight, supplements and a weekly check-in.
- **Everyone their own**: people sign in with a password, a passkey, an OpenID Connect provider or a sign-in proxy;
  an admin invites them. Several people can share one device and switch.
- **Works offline**: changes wait on the phone and are sent when the server is back.
- English and German, metric or imperial, light and dark, two colour themes; reminders through
  [ntfy](https://ntfy.sh); import from OpenNutriTracker, export as JSON and CSV.

Use the training part, the nutrition part, or both.

## Two ways to use it

| | Without a server | With your own server |
|---|---|---|
| For | one person, on one device | you or your household, on all your devices |
| You need | a phone or a computer | a computer that is always on, and Docker |
| Your data is | in the browser on your device, nowhere else | on your server |
| Reminders, signing in, use with Claude | no | yes |

You can start without a server and move to one later: a backup from the app is a server's database file.

### Without a server

Open **<https://mtunix.github.io/pumpernickel/>** on your phone.

1. **Put it on your home screen before you enter anything.** On an iPhone or iPad: open the address in Safari, tap Share,
   then "Add to Home Screen", and start the app from there. On Android: in Chrome's menu, tap "Add to Home screen" or
   "Install app". On a computer you can use it in the browser.
2. **Go through the setup.** If you want your country's products in the food search and the barcode scanner, tap
   "Download" there. Use Wi-Fi: it is 11 MB for Germany and up to 35 MB for others. The app can be used meanwhile.
3. **Save a backup now and then** (More → Data → Backup), and keep the file somewhere else too, e.g. in your cloud
   storage. Nobody else has a copy: if you lose the phone, delete the app or clear the browser's data, the backup is the only
   way to get your data back. On a new phone, choose "I have a backup" in the setup.

After that it works without a connection. What you log stays on your device. The internet is used to load the app, its
updates and the food download. When you scan a barcode that isn't on your device, or search the other
countries, [Open Food Facts](https://world.openfoodfacts.org) gets that barcode or those words. It needs a browser from
2023 or newer (on an iPhone, iOS 16.4).

### With your own server

You need Docker with Compose. The image `ghcr.io/mtunix/pumpernickel` runs on amd64 and arm64 (e.g. a Raspberry Pi).

```sh
git clone https://github.com/mtunix/pumpernickel.git
cd pumpernickel
mkdir -p data && sudo chown 1000:1000 data   # the container runs as uid 1000
docker compose up -d                         # pulls the newest release
```

Then open the setup link the server prints in its log (`docker compose logs pumpernickel`), choose the admin's
username and password, and follow the app's setup. On first start the app also builds its food database (about 1.5 GB
of downloads, up to 10 minutes); it works while that runs. To install the app on a phone, serve it over HTTPS (a
reverse proxy, or `tailscale serve`).

To update: `docker compose pull && docker compose up -d`. The database is updated on start.

The settings most installs need, in a `docker-compose.override.yml` next to the compose file:

| Variable | |
|---|---|
| `TZ` | Your time zone, e.g. `Europe/Berlin`: when reminders go out and which day is today. |
| `PUBLIC_URL` | The address you open the app at, e.g. `https://pumpernickel.example.com`. Needed for passkeys and OIDC. |
| `TRUST_PROXY` | `1` behind one reverse proxy: the rate limits then count each client, and the sign-in cookie knows it came over HTTPS. |
| `FOOD_COUNTRY` | The food database's country until one is picked in the app (default `DE`). |

Everything else (image tags, PostgreSQL, sign-in with OIDC or a proxy, ntfy, upgrading from 0.1.x) is in
**[docs/self-hosting.md](docs/self-hosting.md)**.

#### Data and backups

Your data is one SQLite file, `data/training.db` (or PostgreSQL, if you set `DATABASE_URL`). Back it up while the app
runs with `docker compose exec pumpernickel node server/cli.ts backup /data/backup.db`; PostgreSQL with `pg_dump`.
`foods.db` needs no backup: the app rebuilds it. Details, and how to restore:
[Data and backups](docs/self-hosting.md#data-and-backups).

#### Security

Everyone signs in and sees only their own data. Still, keep the app off the open internet where you can: reach it
through a VPN (Tailscale, WireGuard) or a reverse proxy with HTTPS. The compose file listens on localhost only.
`AUTH=none` turns sign-in off for everyone who reaches the app: only on a private network you trust. Passkeys, PINs on
shared devices, OIDC, sign-in proxies and locked-out admins: [Security](docs/self-hosting.md#security).

## Use it with Claude

`mcp/` is a small MCP server for [Claude Code](https://code.claude.com): it runs on your computer and reaches your
data through the app's API with a personal API token, under the same checks as the app. Not for claude.ai or the
Claude phone app: they connect from Anthropic's cloud, so the app would have to be on the internet.

Make a token on the server (shown once; `read` or `write`):

```sh
docker compose exec pumpernickel node server/cli.ts api-token <username> write "Claude on the laptop"
```

Then, in a checkout of this repository (`npm install`, Node.js 24.2 or newer), add it to Claude Code:

```sh
claude mcp add pumpernickel -s user \
  -e PUMPERNICKEL_URL=https://pumpernickel.example.com -e PUMPERNICKEL_TOKEN=pn_… \
  -- node /path/to/pumpernickel/mcp/server.ts
```

The token ends up in `~/.claude.json` and your shell history; a leading space keeps it out of the history (bash:
`HISTCONTROL=ignorespace`, zsh: `setopt HIST_IGNORE_SPACE`), or read it from a file: `"$(cat ~/.pumpernickel-token)"`.

Claude can then search foods, read and change your foods, recipes and food diary: make a recipe of what you eat, log
it, archive the old food. It can read your training and log it (sets with their reps, kg or bands, boulders per
colour, skips, effort, the day's note), read your records, sessions and the week's sets per muscle group, make, copy,
change or archive an exercise, look through the exercise library and add from it, suggest a swap for the equipment
that is there, set up your gyms and usual equipment, read the weekly check-in, change your plans' weekly entries,
follow a skill and move its next step into your plan, and plan holidays: a week of its own while you are away, with
exercises done differently there kept apart from your usual progression. A `read` token only reads. The training it
reads carries your body weight on each date, for % of body weight: the 7-day average of your weigh-ins, which is a
weigh-in itself when it is the only one in those 7 days; the check-in adds its change, your goal and goal weight, your
worked-out energy expenditure and your supplements of the week. A token reaches no other body data (no list of
weigh-ins, waist or body profile). Besides who you are and your settings, it reaches nothing else: no exercises
deleted, no plans over time started (but by a skill's next step), changed or deleted, no milestones or band changes,
no passwords, passkeys, PINs, sessions or tokens, no admin, export or account deletion. A `write` token can take back
what it can log, day by day: keep it as safe as a password, and revoke it when it may have leaked. With `AUTH=none`
leave `PUMPERNICKEL_TOKEN` out.

## Develop

Requires Node.js 24.2 or newer.

```sh
npm install
npm run dev:server     # API on :3000 (database in data/training.db)
npm run dev:client     # UI on :5173, proxies /api to :3000
npm test               # all tests (Vitest)
npm run e2e            # the end-to-end happy paths in Chromium (Playwright)
npm run typecheck && npm run lint && npm run format:check
npm run screenshots    # these screenshots again, from made-up data
node scripts/dev-instance.ts --seed  # a throwaway instance with made-up data, to look at
```

React, Vite, Tailwind and shadcn/ui on the client; Express 5 and MikroORM on the server, on SQLite (`node:sqlite`) or
PostgreSQL. [docs/reference.md](docs/reference.md) and the files it lists describe how the app counts, every screen, the
API, the food data, the database, where things are in the code, themes and releases.

## Licence

Pumpernickel is free software under the [GNU Affero General Public License v3.0 or later](LICENSE)
(`AGPL-3.0-or-later`). If you run a changed version for other people, you must offer them its source. The app links
to it in More → About.

The food and activity data keep their own licences and need credit: BLS 4.0 (Max Rubner-Institut, CC BY 4.0), USDA
FoodData Central (CC0), Open Food Facts (ODbL; a server downloads it, and the app without one offers extracts of it under
the same licence) and the 2024 Adult Compendium of Physical Activities. [NOTICE.md](NOTICE.md) has the full attributions
and the third-party software.
