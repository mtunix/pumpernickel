<img src="client/public/icons/icon.svg" alt="" width="96" align="right">

# Pumpernickel

[![CI](https://github.com/mtunix/pumpernickel/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/mtunix/pumpernickel/actions/workflows/ci.yml)

A self-hosted training log and nutrition tracker, as an installable web app (PWA): for you alone, or for a household
where everyone signs in and sees only their own data.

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
- Sign-in with a password, a passkey or an OpenID Connect provider, or through a sign-in proxy. An admin invites
  more people; each has their own data. Several people can be signed in on one device and switch between them.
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

Then open the setup link the server prints in its log (`docker compose logs pumpernickel`): there you choose the
admin's username and password (see Security). Then follow the app's setup. To install it on a phone it must be served
over HTTPS (see Security). More → About shows the version you run.

The image tags:

| Tag | |
|---|---|
| `:latest` | The newest release. |
| `:X.Y.Z`, `:X.Y`, `:X` | A release, or the newest release of that minor or major version, to pin one. |
| `:edge` | The newest commit on `dev` that passed CI, not released yet. |

To pin a version, set `image: ghcr.io/mtunix/pumpernickel:0.2` (for example) in `docker-compose.override.yml` (below).

Without Compose, mount a folder at `/data` (owned by uid 1000) and set the settings below with `-e`:

```sh
docker run -d --name pumpernickel --restart unless-stopped -p 127.0.0.1:3000:3000 \
  -v "$PWD/data:/data" -e TZ=Europe/Berlin ghcr.io/mtunix/pumpernickel:latest
```

To build it from source instead, run `docker compose up -d --build` in the checkout. The image it builds gets the same
name as the published one, so a later `docker compose pull` replaces it. The build skips the tests and the type check
(CI runs them on every commit); `docker build --target test .` runs them in the build's container.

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

Since 0.2.1 the image has Node and nothing else: no shell or other tools, so `docker exec … sh` doesn't work, but
`docker exec … node …` (e.g. `server/cli.ts`) does. To look at the data, use the folder mounted at `/data`.

### Upgrading from 0.1.x to 0.2.0

0.2.0 adds signing in. Everyone who uses the app signs in, and all the data there is now becomes the first admin's:
yours, once you claim it with the setup link. In this order:

1. **Back up** `training.db` (see Data and backups). The first start of 0.2.0 changes the file; don't run 0.1.x on
   it afterwards (it starts, but can't save some changes and puts others where 0.2.0 doesn't look). To go back,
   restore the backup.
2. **Update** as above. If you pinned `:0.1`, pin `:0.2`. Worth setting now (see Configuration): `PUBLIC_URL`, the
   address you open the app at (the setup link then starts with it, and with an `https://` address passkeys are on;
   without it the log says once at start that they are off, and why), and behind a reverse proxy `TRUST_PROXY`.
3. **The first start** brings the database up to date before the app answers. The log says each step: an old
   `training.db` is adopted (its tables brought to the new shape, with all your data, in one step that either completes
   or leaves the file unchanged), then each migration is applied. Everything in the file is given to an admin account
   called `admin` that nobody can sign in to yet. Then the log shows a setup link:
   `docker compose logs pumpernickel | grep Setup`.
4. **Claim your data**: open the setup link (put in your address for `<this server>`, unless `PUBLIC_URL` is set).
   Choose a username, a name to show and a password (or a passkey, where they are on). You are signed in, and the data
   that was there is yours. The link works once, for 24 hours; until someone has used it, every start prints a new
   one (and the older ones stop working). Instead of the link you can set `ADMIN_USERNAME` and `ADMIN_PASSWORD` for
   this start (remove them again afterwards, see Security).
5. **On a phone with the app installed**: the app there stays 0.1.x until it takes the new version. It shows "A new
   version of the app is ready" with **Reload**, or takes it by itself at its next launch. Until then it can't load
   anything new, and a change it had waiting to be sent shows as "Not saved: … Please sign in.": don't discard it.
   After the reload the app shows the sign-in page (this first start of the new version needs a connection). Sign in
   as the admin you set up: what the phone kept from before (changes waiting to be sent, the data saved for offline
   use, its settings) becomes yours, and the waiting changes are sent. Someone else signing in on it first gets none
   of it; it waits for you.

Then invite the others in **More → Users → Invite someone** (see Security). They start with their own, empty data.

To keep the app open without signing in, as in 0.1.x, set `AUTH=none`: everyone who reaches the app uses the first
person's data (all the data there was), and there are no other people. Only on a private network (see Security).

### Configuration

Environment variables of the `pumpernickel` service:

| Variable | Default | |
|---|---|---|
| `DB_PATH` | `/data/training.db` in the image, `data/training.db` with `npm start` | Your data (SQLite), unless `DATABASE_URL` is set. |
| `DATABASE_URL` | none | Where your data is instead: `postgres://user:password@host:5432/database` for PostgreSQL, or `sqlite:///absolute/path.db`. See Database. |
| `FOODS_DB_PATH` | `foods.db` next to `DB_PATH` | Food reference data, rebuilt by the app. |
| `FOOD_COUNTRY` | `DE` | Food country until one is picked in the app (More → Data). ISO 3166-1 alpha-2 code. |
| `FOOD_IMPORT` | `auto` | `auto`: build the food database at first start, after a country change and monthly. `manual`: only when started in the app. `off`: never (command line only). |
| `TZ` | UTC | The household's time zone: when the reminders go out, and which day is today on the server (a day is completed once it is over, today's plan counts as Planned, archiving changes today's plan). Set it to yours. |
| `NTFY_URL` | none | Default ntfy server for reminders (they are off until switched on in the app). |
| `NTFY_SERVERS` | none | Other ntfy servers people may choose for their reminders (e.g. your own on the LAN, `http://192.168.1.5:8080`), comma-separated. `NTFY_URL`'s is always allowed; any other is refused. |
| `NTFY_TOKEN` | none | Token, if the ntfy topic needs one. Sent to `NTFY_URL`'s server only, never to a server someone enters in the app. |
| `APP_URL` | none | Address opened when a reminder is tapped. |
| `PORT` | `3000` | Port inside the container. |
| `TRUST_PROXY` | not trusted | The reverse proxy in front, so the rate limits count each client on its own: `1` for one proxy (the number of proxies), or their addresses or subnets. Without it, everyone behind the proxy counts as one client. Set it behind a proxy, also for the sign-in cookie's `Secure` (see Security). |
| `RATE_LIMIT` | on | `off`, or a number every rate limit is multiplied by (`2` allows twice as many requests). `off` also lifts the limit on failed sign-ins. |
| `AUTH` | `accounts` | `accounts`: people sign in (with a password, a passkey, and an OIDC provider if set up). `header`: a sign-in proxy in front names the person (see Security). `none`: nobody signs in, everyone who reaches the app uses the first person's data (only on a private network). |
| `PASSWORD_LOGIN` | `true` | `false` switches signing in with a password off. Only with OIDC set up or passkeys on (else the server refuses to start: no way in would be left). |
| `PUBLIC_URL` | none | The address you open the app at, e.g. `https://pumpernickel.example.com`: the start of the setup, sign-in, invite and reset links, and the one address (besides the server's own) changes may come from. Set it when a proxy in front changes the host name. Needed for OIDC (the provider sends people back to it) and for passkeys: then it must be `https://` with a domain name (not an IP address), or `http://localhost` on this machine. Passkeys work only at this one address: opened at another (an IP address, another name of the same server), the app offers none, and a passkey made here stops working when its host name changes. |
| `PASSKEYS` | on where `PUBLIC_URL` allows them | Sign in with passkeys (with `AUTH=accounts`). `false` switches them off. Unset, they are on when `PUBLIC_URL` is one passkeys work at (above), else off (the log says why at start). `true` stops the start when they can't be on. |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | none | Sign in with an OpenID Connect provider (with `AUTH=accounts`): its issuer URL (`https://`; `http://` only on this machine), and the app's client at it. All three or none. See Security. |
| `OIDC_NAME` | the issuer's host | The provider's name on the buttons ("Sign in with …"), up to 60 characters. |
| `AUTH_HEADER` | none | With `AUTH=header`: the request header the proxy names the person in, e.g. `Remote-User`. |
| `AUTH_TRUSTED_PROXIES` | none | With `AUTH=header`: the proxy's addresses or subnets (e.g. `172.20.0.5` or `172.20.0.0/24`, several separated by commas). The header counts only on requests that come straight from one of them. |
| `AUTH_ADMINS` | none | With `AUTH=header`: the names (as the proxy sends them) that are admins, separated by commas; everyone else is a member. At least one. |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | none | The first admin's username and password (10 to 256 characters), set at start while no admin has a password. Never overwrites a password. Both or neither. |
| `SESSION_DAYS` | `30` | How long a device stays signed in without being used (1 to 365). Each use extends it; after a year it ends anyway. |
| `COOKIE_SECURE` | `auto` | The sign-in cookie's `Secure` flag: `auto` sets it when the request came over HTTPS (behind a proxy: with `TRUST_PROXY`), `true` always, `false` never. |

Memory: about 160 MB at rest and about 230 MB after many requests (with the compose file's heap limit), plus about
400 MB while the food import runs (it runs in a child process at low priority). The compose file sets
`mem_limit: 768m`.

### Database

By default the data, everyone's, is in one SQLite file, `training.db` (`DB_PATH`). That needs nothing else.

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

- SQLite: `node server/cli.ts backup <file>` writes a complete copy of `training.db` to a new file, also while the
  server runs. In the container (the image has no shell or `sqlite3`), into the data folder:
  `docker compose exec pumpernickel node server/cli.ts backup /data/backup-2026-12-18.db`. It never overwrites a
  file. To restore, stop the server, put the copy in place of `training.db` and delete any `training.db-wal` and
  `training.db-shm` next to it.
  Copying `training.db` itself while the server runs is not safe: the latest changes are in `training.db-wal` next
  to it (SQLite's write-ahead log) until they are written into the file. After a clean stop (`docker compose stop`)
  they are, and the file alone is complete. Keep `training.db` on a local disk, not a network share.
- PostgreSQL: `pg_dump`, e.g. `docker compose exec postgres pg_dump -U pumpernickel pumpernickel > backup.sql`.

`foods.db` and the `foods.db.*` work files don't need a backup: the app rebuilds them from the sources.
More → Data also exports everything as JSON or CSV.

### Security

People sign in with a username and password or a passkey (`AUTH=accounts`, the default), with an OpenID Connect
provider if you set one up, or through a sign-in proxy in front (`AUTH=header`). Every request for someone's data needs a signed-in
person; everyone sees and changes only their own data. Still, keep the app off the open internet where you can: reach
it through a VPN (such as Tailscale or WireGuard) or a reverse proxy with HTTPS. The default compose file only listens
on localhost.
The app doesn't compress its answers: let the reverse proxy do it (gzip or brotli, e.g. `encode zstd gzip` in Caddy,
`gzip on;` in nginx), since the main JS bundle is ~900 KB and ~270 KB gzipped.

- **The first admin**: while no admin has a password, the server prints a setup link at start:
  `Setup: open http://<this server>/setup/admin?token=… to choose the admin's username and password`. Open it (put
  in your address for `<this server>`, or set `PUBLIC_URL`), choose a username and a password, and you are signed in.
  The link works once and for 24 hours; a restart prints a new one. Whoever opens it first becomes the admin and gets
  the data already there, so don't share the log. Instead of the link: set `ADMIN_USERNAME` and `ADMIN_PASSWORD` for
  the first start; they are used only while no admin has a password and never overwrite one. Once you can sign in,
  remove them from the environment again: they aren't used any more, and stay readable there (`docker inspect`).
- **Passwords**: 10 to 256 characters, any characters. They are stored as scrypt hashes. Usernames are 1 to 64
  characters, the letters a–z, digits, `.`, `_` and `-`; capitals are read as small letters.
- **Several people**: an admin invites them in **More → Users → Invite someone** (as a member or an admin). The app
  shows the invite link once: send it to them (a chat, a message). It works once, for 7 days; there they choose their
  username and password and start with their own setup. Open invites are listed there and can be withdrawn. Everyone
  sees and changes only their own data, admins too: an admin manages the accounts, the food country and the food
  import, never anyone's data. The list of people shows names, roles and when they last signed in, nothing more.
- **Forgot a password?** An admin makes a **reset link** for them in More → Users. It works once, for 24 hours (send it
  the same day); they set a new password there (or make a new passkey, "Use a passkey instead"), and every device they
  were signed in on is signed out. The admin never sees or sets the password. A reset link and an invite let someone
  in, so the app asks the admin to have signed in within the last 15 minutes (on this device, and nobody switched to
  them since), or for their password, before it makes one. A reset done with a new passkey leaves a password the person had valid: they change it in More → Account if
  someone else might know it.
- **Roles and disabling**: an admin can make someone an admin or a member, and **disable** an account (they can't
  sign in and are signed out everywhere at once; their data stays) or enable it again. There is always an admin who
  can sign in: the app refuses to demote, disable or delete the last one.
- **Deleting an account**: an admin deletes someone in More → Users, or anyone deletes their own in More → Account
  (with their password, where passwords are a way in; someone without a password, with passkeys or a provider's login
  only, is asked once more but nothing else, also on a device where they signed in long ago). They are signed out everywhere and can't sign in; **30 days later** the account and all its
  data are removed for good (the server checks at start and once a day). Until then an admin can undo the delete.
  Someone who wants their data after all: undo the delete, they sign in and download it (More → Account), delete
  again. A disabled or deleted account is told so only after the right password.
- **Locked out as the admin?** On the server: `docker compose exec pumpernickel node server/cli.ts login-link <username>`
  prints a link that signs that person in on the device that opens it, once, within 15 minutes. Signed in by it, they
  can set a new password without the old one, or add a passkey (for 15 minutes). The server's log says that a link was
  used, never the link.
- **Passkeys** (on where `PUBLIC_URL` is an `https://` address, see Configuration): a passkey is a key your phone,
  computer, password manager or security key keeps for this app; signing in with it takes your fingerprint, face or
  the device's PIN, and nothing to type. It can't be phished: it works only at `PUBLIC_URL`. Add one in **More →
  Account → Passkeys** (up to 20; list, rename, remove there), or on the sign-in link's page; new people can sign up
  with one on their invite's page, and the admin's setup link can be completed with one. Adding one needs a sign-in
  within the last 15 minutes, or your password (where you have one), so that someone using your open session can't
  add a lasting way in; the same goes for linking a provider's login. A switch to you on a shared device (below) is
  no such sign-in, even within the 15 minutes: after one, the app asks your password, or to sign in again. Someone with passkeys only (no password) is
  fine: the app never asks them for one. **Lost the device with your only passkey?** An admin makes a reset link: there
  you make a new passkey ("Use a passkey instead"), and every device you were signed in on is signed out (your other
  passkeys stay: remove the lost one in More → Account). Or the command line's sign-in link above, then add a passkey.
  With `PASSWORD_LOGIN=false` and passkeys on, passkeys (and OIDC, if set up) are the only ways in: the sign-in,
  invite, setup and reset pages offer only them. Passkeys are made for `PUBLIC_URL`'s host name: **changing it** (a
  new domain) makes every passkey stop working; everyone then needs another way in (a password, a provider's login, a
  reset link) to add a new one. The app asks no attestation (it doesn't check or record which kind of device made a
  passkey) and accepts synced passkeys. If making a passkey fails after the device made it (an invite used meanwhile,
  a lost connection), the device may keep a passkey the app never stored: it doesn't work, remove it in the device's
  password or passkey settings.
- **Several people on one device** (a shared tablet, the family computer): with `AUTH=accounts`, more people can be
  signed in in one browser and switch between them. The button with your initials at the top right opens "Who's
  using this?": the others signed in here (with how many of their changes still wait to be sent), **Add person** (the
  sign-in page; Cancel goes back to you, or with a PIN of yours it locks first, so going back asks it), **Lock** (when
  you have a PIN: nobody is shown until someone picks themselves) and sign out, you or another person. To hand the
  device to someone else safely, set a PIN, or Lock. Switching needs a connection. Each person sees only their own data, also offline;
  every tab follows a switch. **A PIN** (More → Account → PIN, 4 to 6 digits) is asked before anyone switches to you
  here. It keeps someone else at this browser from switching to you, and so from seeing your data in the app or
  changing it on the server through this device. The PIN is yours, not the device's: it is asked on every device
  you are signed in on. After 5 wrong PINs on one device you are signed out on that device only, and sign in again
  there. It does not encrypt what the device keeps for you offline (someone with the browser's developer tools can
  read it), and it is no way in from anywhere else. People who need more should use their own browser profile or
  device. Without a PIN, anyone at the device can switch to you with one tap — admins included — and someone who
  stole the browser's sign-in cookie reaches everyone signed in there without a PIN. Someone using your session can
  also set a PIN for you (none is asked to set one); you then sign in again and change or remove it in More →
  Account. Don't reuse a PIN
  from elsewhere (a bank card's, a phone's): it is stored hashed, but someone who got hold of the database could find
  a short PIN quickly.
- **HTTPS**: a device stays signed in with a cookie (`pn_device`, HttpOnly, SameSite=Lax). Over HTTPS it is `Secure`,
  so the browser never sends it unencrypted. Behind a reverse proxy that does the HTTPS, set `TRUST_PROXY` (e.g. `1`)
  so the server knows the request came over HTTPS, or `COOKIE_SECURE=true`. Over plain HTTP (localhost, a VPN) the
  cookie works without `Secure`.
- **Sessions**: a device stays signed in for `SESSION_DAYS` (30) after it was last used, and a year at most. Changing
  your password signs out your other devices. More → Account changes your name and password, lists the devices you are
  signed in on (sign out one you no longer use from there), downloads your data and deletes your account.
- **On a device**: what the app keeps on a phone or computer for working offline (changes waiting to be sent, saved
  data, your settings) is kept per person who signs in there, and never shown or sent as anyone else's. When your
  session ends while the app is open, it shows the sign-in page; changes still waiting stay on the device and are sent
  once you sign in again. **More → Sign out** ends the session and deletes your data from that device (it stays on the
  server); with changes not sent yet, it says how many and that they would be lost, so wait until they are sent if you
  can. Signing out needs a connection.
- **Guessing**: after 10 failed sign-ins in 15 minutes from one address, or for one username (whether anyone has it
  or not), the server refuses more for the rest of the 15 minutes. Failed passkey sign-ins count per address; a wrong
  password asked when you are signed in already (adding a passkey, changing it) counts per address and per person (for
  an admin's reset link or invite: per person only). Behind a proxy that needs `TRUST_PROXY`, or
  everyone shares one count.
- **Other sites**: the server refuses a change (anything but reading) that is not JSON and lacks the app's own
  header, or that comes from another site's page (its `Origin`). That stops other pages you open from changing your
  data through your browser, also with `AUTH=none`. If the app's own changes are refused behind a proxy ("This change
  comes from another site"), the proxy changes the host name: set `PUBLIC_URL` to the address you open, or
  `TRUST_PROXY` so the forwarded host counts.
- **Without signing in**: `AUTH=none` turns sign-in off: anyone who can reach the app reads and changes the first
  person's data, as before there was a login. Only on a private network you trust. There are no other people then
  (no invites, no More → Users).
- **Invite and reset links** are only ever shown to the admin who made them (never in the log); set `PUBLIC_URL` so
  they carry the address people open (without it, the address the admin's browser used).
- **Sign in with an OIDC provider** (Keycloak, Authentik, Authelia, Kanidm, Google and the like): set `OIDC_ISSUER`,
  `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` (and `OIDC_NAME`, the button's name) and `PUBLIC_URL`. The sign-in page then
  has "Sign in with …" under the password form. It is **invited only**: a login of the provider signs in only the
  account it is linked to. Someone new gets an invite as always and chooses "Sign up with …" on the invite's page;
  someone with an account links their login in **More → Account → Linked sign-ins** (and can unlink it, unless it is
  their last way in). The admin's setup link has "Set up with …" too. A login nobody here has is refused, and nothing
  is made. With `PASSWORD_LOGIN=false` the provider is the only way in (the sign-in, invite and setup pages show only
  its button; the command line's sign-in link still works for emergencies). While the provider can't be reached, its
  button is off and the server keeps trying; the app starts either way. At the provider, make a confidential client
  (with a secret) for the authorization code flow, with the redirect URI `<PUBLIC_URL>/api/auth/oidc/callback` and the
  scopes `openid profile email`:

  ```yaml
  environment:
    PUBLIC_URL: https://pumpernickel.example.com
    OIDC_ISSUER: https://id.example.com/realms/home   # the issuer, as in its /.well-known/openid-configuration
    OIDC_CLIENT_ID: pumpernickel
    OIDC_CLIENT_SECRET: ${OIDC_CLIENT_SECRET}          # from an .env file next to the compose file, not in it
    OIDC_NAME: Home ID
  ```

- **Behind a sign-in proxy** (`AUTH=header`): a proxy in front (Authelia or oauth2-proxy with Caddy, Traefik or nginx;
  `tailscale serve`) signs people in and names them in a header. The app then has no sign-in page, passwords, devices
  or sign-out: the proxy does that, and whoever it names is signed in, with the next request (signing out happens
  there). The header counts only on requests whose connection comes straight from `AUTH_TRUSTED_PROXIES` (never from
  `X-Forwarded-For`); others are not signed in. Keep that list as narrow as you can (the proxy's own address): anything
  else in it could name anyone. The proxy must **set or remove the header on every request**, so that a client can't
  send its own. A name the app hasn't seen gets a new account; `AUTH_ADMINS` says who is an admin, at every request
  (the last admin is kept until another has come). **The app believes the proxy's names**: a name the proxy sends is
  that person, and a name that is an account's username here (one from before, with `AUTH=accounts`) becomes that
  account with all its data. So the proxy's sign-in must not let anyone **register a name or change their own**
  (Authelia's file of users, an identity provider without open sign-up); else whoever first registers `ann` there is
  Ann here, and an admin when `ann` is in `AUTH_ADMINS`. Admins still disable and delete accounts in More → Users; there are
  no invites, reset links or role changes there. With Caddy and Authelia:

  ```
  pumpernickel.example.com {
      request_header -Remote-User                 # never the client's own
      forward_auth authelia:9091 {
          uri /api/authz/forward-auth
          copy_headers Remote-User
      }
      reverse_proxy pumpernickel:3000
  }
  ```

  ```yaml
  environment:
    AUTH: header
    AUTH_HEADER: Remote-User
    AUTH_TRUSTED_PROXIES: 172.20.0.5     # the proxy's address as the app sees it (docker network inspect …)
    AUTH_ADMINS: ann
  ```

  A request from another address, or without the header, gets "Not signed in" (and the log says once per address that
  a header came from somewhere untrusted). Don't publish the app's port past the proxy.
- **Moving from one person to OIDC or a proxy**: with `AUTH=header`, the first name in `AUTH_ADMINS` the proxy sends
  takes over the first admin with the data there is, as long as that admin was never set up (no password: the setup
  link not used); an account set up before keeps its data when the proxy sends exactly its username. For OIDC: sign in
  with your password as before, link your provider's login in More → Account, and only then set
  `PASSWORD_LOGIN=false` if you want to. Still never set up: the setup link at start has "Set up with …".

The server also limits how many requests one client may make, with stricter limits for imports, exports, lookups on
other servers and failed sign-ins (see [Rate limits](docs/reference.md#rate-limits)). Behind a reverse proxy, set
`TRUST_PROXY` so each client counts on its own. All the details: [Accounts and sign-in](docs/reference.md#accounts-and-sign-in).

## Develop

Requires Node.js 24.2 or newer; the image uses Node 26 (it runs the TypeScript server directly).

```sh
npm install
npm test               # all tests (Vitest)
npm run e2e            # the end-to-end happy paths in Chromium (Playwright; once: npx playwright install chromium)
npm run typecheck
npm run lint           # ESLint
npm run format         # Prettier formats everything; npm run format:check only checks (as CI does)
npm run licenses:check # the npm packages the app ships have licences compatible with the AGPL
npm run migrations -- check  # the migrations match the code, for SQLite and PostgreSQL
npm run dev:server     # API on :3000 (database in data/training.db)
npm run dev:client     # UI on :5173, proxies /api to :3000
```

The server's tests run on SQLite. To run them on PostgreSQL too: `TEST_DATABASE_URL=pglite npx vitest run --project
server` (PostgreSQL in the test process, nothing to install), or a `postgres://` URL of a throwaway database.

`npm run e2e` builds the app and walks what a person does with it (the first run, training, the diary, offline,
accounts, …) in a phone-sized Chromium against the built app and a server of its own, on a temporary data folder and
port 3917 (`E2E_PORT` for another); it never touches `data/`. Happy paths only: the rest is tested closer to the code.
See *End-to-end tests* in [docs/reference.md](docs/reference.md#develop).

Two TypeScripts are installed. `tsc` (the type check) is TypeScript 7, the native compiler, as `@typescript/native` in
`package.json`. The `typescript` package is TypeScript 6 (`@typescript/typescript6`, which has only a `tsc6`): it is
there for typescript-eslint, which parses with TypeScript's JavaScript API, and 7.0 has none. So ESLint uses only
rules that need no type information (with them a run took over a minute). Prettier's settings are in
`prettier.config.js`; the Markdown files are left as they are written. The commit that formatted everything is in
`.git-blame-ignore-revs`: `git config blame.ignoreRevsFile .git-blame-ignore-revs` makes `git blame` skip it.

The stack: React, Vite, Tailwind and shadcn/ui on the client; Express 5 and MikroORM on the server, on SQLite
(`node:sqlite`) or PostgreSQL; no native modules. [docs/reference.md](docs/reference.md) describes how the app
counts, every screen, the API, the food data pipeline, the database and where things are in the code.

### Themes

A colour theme is one file in `client/themes/`. To add one, copy `rye-field.theme.ts` to `<your-id>.theme.ts`, set
its `id` and `name` and change the colours; it then shows in More → Settings → Theme. `npm run typecheck` reports a
missing colour and `npm test` checks the contrast of every text on its background. See *Adding a theme* in
[docs/reference.md](docs/reference.md).

### Releases

Work happens on `dev`; `master` only moves to a commit of `dev` that bumps the version. The version is `version` in
`package.json`. To release: bump it on `dev`, push, and once CI has passed fast-forward `master` to that commit with
`git push origin dev:master` (GitHub's merge buttons make a new commit instead). The rest is automatic: when CI has
passed on `master`, the Image workflow tests and builds the images on both platforms, pushes `:X.Y.Z`, `:X.Y`, `:X`
and `:latest`, tags the commit `vX.Y.Z` and creates the GitHub Release. A push to `master` without a new version fails
and publishes nothing. Each push to `dev` that passes CI updates `:edge`.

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
