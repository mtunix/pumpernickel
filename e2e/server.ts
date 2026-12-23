// The server under test (playwright.config.ts's webServer): the built app (npm run build) served by server/main.ts as
// in production, on the run's own temporary data folder (deleted when the server stops), so a run never touches data/.
// Its log goes to server.log in that folder, where the first run reads the admin's setup link as a person reads it in
// the log; errors go to the console too.
import { spawn } from 'node:child_process'
import { createWriteStream, rmSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.env.E2E_DATA_DIR
if (!dir) throw new Error('E2E_DATA_DIR is not set (playwright.config.ts sets it).')

// The server's settings come from playwright.config.ts alone (it sets those checked below): none of the shell's (a
// DATABASE_URL, an AUTH) leaks in.
const settings = [
  'ADMIN_PASSWORD',
  'ADMIN_USERNAME',
  'APP_URL',
  'APP_VERSION',
  'AUTH',
  'AUTH_ADMINS',
  'AUTH_HEADER',
  'AUTH_TRUSTED_PROXIES',
  'CLIENT_DIR',
  'COOKIE_SECURE',
  'DATABASE_URL',
  'FOOD_COUNTRY',
  'FOODS_DB_PATH',
  'LISTEN_ADDRESS',
  'NTFY_TOKEN',
  'NTFY_URL',
  'OIDC_CLIENT_ID',
  'OIDC_CLIENT_SECRET',
  'OIDC_ISSUER',
  'OIDC_NAME',
  'PASSKEYS',
  'PASSWORD_LOGIN',
  'SESSION_DAYS',
  'TRUST_PROXY',
]
const env: NodeJS.ProcessEnv = { ...process.env, DB_PATH: join(dir, 'training.db') }
for (const name of settings) delete env[name]
for (const name of ['FOOD_IMPORT', 'PUBLIC_URL', 'PORT', 'RATE_LIMIT', 'TZ'])
  if (!env[name]) throw new Error(`${name} is not set (playwright.config.ts sets it).`)

const log = createWriteStream(join(dir, 'server.log'))
const server = spawn(process.execPath, ['server/main.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
server.stdout.pipe(log, { end: false })
server.stderr.pipe(log, { end: false })
server.stderr.pipe(process.stderr)
// Playwright stops the web server with a signal: the server shuts down as it does for docker stop.
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => server.kill(signal))
// Then the data folder goes: each run starts from a fresh one.
server.on('exit', (code) => {
  log.end(() => rmSync(dir, { recursive: true, force: true }))
  process.exitCode = code ?? 1
})
