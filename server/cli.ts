// The command line, for whoever runs the server (README, "Security"; docs/reference/accounts.md, "Accounts and
// sign-in"):
//   node server/cli.ts login-link <username>
// prints a sign-in link for that person: it works once, within 15 minutes, also with PASSWORD_LOGIN=false (for
// someone without a password, or who forgot it: signed in by the link, they may set a new one without the old one).
// It reads the same environment as the server (DATABASE_URL or DB_PATH, AUTH, PUBLIC_URL) and may run while the
// server runs. The link is printed here only, never in the server's log.
//   node server/cli.ts api-token <username> <read|write> <name> [--expires <time>]
//   node server/cli.ts api-tokens <username>
//   node server/cli.ts revoke-token <username> <id>
// make an API token for that person (auth/api-tokens.ts; AUTH=accounts only), list theirs, revoke one of theirs. A new
// token is printed alone on stdout (to pipe it on), what it is on stderr; it is shown this once.
//   node server/cli.ts backup <file>
// writes a copy of training.db (SQLite) to file, which must not exist yet, also while the server runs (backup.ts;
// README, "Data and backups"). PostgreSQL is backed up with pg_dump.
//   node server/cli.ts migrate-dry-run <file>
// runs this version's migrations, and what the server's start does to a database, on a copy of the SQLite file (never
// on the file itself), and says which ran, the tables whose rows changed and SQLite's checks of the copy: exit code 0
// when no table lost rows and the checks find no problem the file didn't have before (dry-run.ts). A deploy runs it
// with the new image on a backup.
//   node server/cli.ts row-counts [file]
// prints the rows of each table of the SQLite file (by default the server's database) as JSON, without writing to it
// (row-counts.ts): a deploy compares them before and after (scripts/deploy.ts; docs/reference/develop.md, "Develop").
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { EntityManager } from '@mikro-orm/core'
import { addApiToken, apiTokensOf, askedEnd, maxApiTokens, revokeApiToken, tokenName, tokenNameLength } from './auth/api-tokens.ts'
import { createLink, linkLifetimeMs } from './auth/links.ts'
import { linkBase } from './auth/setup.ts'
import { authSettings } from './auth/settings.ts'
import { backupSqlite, BackupRefused } from './platform/backup.ts'
import { describeDryRun, migrateDryRun } from './platform/dry-run.ts'
import { openDatabase } from './db.ts'
import { databaseConfig, type DatabaseConfig } from './platform/orm.ts'
import { countRows, DatabaseFileRefused } from './platform/row-counts.ts'
import { normalUsername, User, type UserRow } from './platform/users.ts'

const usage = [
  'Usage: node server/cli.ts login-link <username>',
  '       node server/cli.ts api-token <username> <read|write> <name> [--expires <time>]',
  '       node server/cli.ts api-tokens <username>',
  '       node server/cli.ts revoke-token <username> <id>',
  '       node server/cli.ts backup <file>',
  '       node server/cli.ts migrate-dry-run <file>',
  '       node server/cli.ts row-counts [file]',
].join('\n')

/** What to print (out: on stdout with code 0, else on stderr; note: on stderr, always), and the exit code. */
type Result = { out: string; note?: string; code: number }
type Env = Record<string, string | undefined>

/** Runs the command args (process.argv after the script) with env; what to print, and the exit code. */
export async function runCli(args: string[], env: Env): Promise<Result> {
  const [command, ...rest] = args
  if (command === 'api-token') {
    // <username> <read|write> <name>, and --expires <time> anywhere after the command. An empty name is a name not
    // right (exit 1, as one of spaces); an empty username or end, the usage.
    const at = rest.indexOf('--expires')
    const expires = at < 0 ? undefined : rest[at + 1]
    const [username, scope, name, ...more] = at < 0 ? rest : rest.filter((_, index) => index !== at && index !== at + 1)
    if (more.length === 0 && username && name !== undefined && (at < 0 || expires) && (scope === 'read' || scope === 'write'))
      return makeToken(username, scope, name, expires, env)
    return { out: usage, code: 2 }
  }
  if (rest.some((argument) => !argument)) return { out: usage, code: 2 }
  if (command === 'login-link' && rest.length === 1) return loginLink(rest[0], env)
  if (command === 'backup' && rest.length === 1) return backup(rest[0], env)
  if (command === 'migrate-dry-run' && rest.length === 1) return dryRun(rest[0])
  if (command === 'row-counts' && rest.length <= 1) return rowCounts(rest[0], env)
  if (command === 'api-tokens' && rest.length === 1) return listTokens(rest[0], env)
  if (command === 'revoke-token' && rest.length === 2) return revokeToken(rest[0], rest[1], env)
  return { out: usage, code: 2 }
}

/** backup <file>: a copy of the SQLite file the server uses (backup.ts). */
async function backup(file: string, env: Env): Promise<Result> {
  const database = databaseConfig(env)
  if (database.kind === 'postgres') return { out: 'DATABASE_URL is PostgreSQL: back it up with pg_dump (README.md, "Data and backups").', code: 1 }
  const target = resolve(file)
  try {
    await backupSqlite(database.path, target)
  } catch (error) {
    if (error instanceof BackupRefused) return { out: error.message, code: 1 }
    throw error
  }
  return { out: `Backed up ${database.path} to ${target}.`, code: 0 }
}

/**
 * migrate-dry-run <file>: the migrations, and the rest of what the server's start does (openDatabase), on a copy of
 * the SQLite file (dry-run.ts); exit code 0 when no table lost rows and SQLite's checks pass.
 */
async function dryRun(file: string): Promise<Result> {
  const path = resolve(file)
  try {
    return describeDryRun(path, await migrateDryRun(path, { open: openDatabase }))
  } catch (error) {
    if (error instanceof BackupRefused || error instanceof DatabaseFileRefused) return { out: error.message, code: 1 }
    return { out: `The dry run failed on the copy of ${path}: ${(error as Error).message}`, code: 1 }
  }
}

/** row-counts [file]: the rows of each table of the SQLite file, or of the server's, as JSON (row-counts.ts). */
async function rowCounts(file: string | undefined, env: Env): Promise<Result> {
  let path
  if (file !== undefined) path = resolve(file)
  else {
    const database = databaseConfig(env)
    if (database.kind === 'postgres') return { out: 'DATABASE_URL is PostgreSQL: row-counts counts the rows of a SQLite file.', code: 1 }
    path = database.path
  }
  try {
    return { out: JSON.stringify(countRows(path), null, 2), code: 0 }
  } catch (error) {
    if (error instanceof DatabaseFileRefused) return { out: error.message, code: 1 }
    throw error
  }
}

/** The refusal when the SQLite file config names isn't there (opening it would make an empty database), or undefined. */
function noDatabase(config: DatabaseConfig): Result | undefined {
  if (config.kind === 'postgres' || existsSync(config.path)) return undefined
  return { out: `There is no database at ${config.path}.`, code: 1 }
}

/** login-link <username>: a sign-in link for that person. */
async function loginLink(username: string, env: Env): Promise<Result> {
  const auth = authSettings(env)
  if (auth.mode === 'none') return { out: 'AUTH=none: nobody signs in, so there are no sign-in links.', code: 1 }
  if (auth.mode === 'header') return { out: 'AUTH=header: the proxy in front signs people in, so there are no sign-in links.', code: 1 }
  const config = databaseConfig(env)
  const missing = noDatabase(config)
  if (missing) return missing
  const orm = await openDatabase(config)
  try {
    const em = orm.em.fork()
    const name = normalUsername(username)
    const person = await em.findOne(User, { username: name })
    if (!person) return { out: `Nobody has the username "${name}".`, code: 1 }
    if (person.deleteAfter) return { out: `"${name}" is deleted: an admin undoes the delete first (More → Users).`, code: 1 }
    if (person.disabledAt) return { out: `"${name}" is disabled: an admin enables them again first (More → Users).`, code: 1 }
    const token = await createLink(em, 'login', person.id)
    const minutes = linkLifetimeMs.login / 60_000
    return {
      out: `A sign-in link for "${name}", valid ${minutes} minutes and once (a new one replaces it):\n` + `${linkBase(auth)}/login/link?token=${token}`,
      code: 0,
    }
  } finally {
    await orm.close()
  }
}

/** The refusal of an API token command where AUTH isn't accounts (tokens are for AUTH=accounts only), or undefined. */
function tokensOff(env: Env): Result | undefined {
  const auth = authSettings(env)
  if (auth.mode === 'none') return { out: 'AUTH=none: nobody signs in, so there are no API tokens.', code: 1 }
  if (auth.mode === 'header') return { out: 'AUTH=header: the proxy in front signs people in; API tokens are for AUTH=accounts only.', code: 1 }
  return undefined
}

/**
 * Runs work with the database of env and the person of username (normalised), or answers that nobody has it; with
 * AUTH other than accounts, the refusal (tokensOff) without opening the database.
 */
async function withPerson(username: string, env: Env, work: (em: EntityManager, person: UserRow) => Promise<Result>) {
  const off = tokensOff(env)
  if (off) return off
  const config = databaseConfig(env)
  const missing = noDatabase(config)
  if (missing) return missing
  const orm = await openDatabase(config)
  try {
    const em = orm.em.fork()
    const name = normalUsername(username)
    const person = await em.findOne(User, { username: name })
    if (!person) return { out: `Nobody has the username "${name}".`, code: 1 }
    return await work(em, person)
  } finally {
    await orm.close()
  }
}

/** api-token <username> <read|write> <name> [--expires <time>]: a new API token for that person, shown this once. */
function makeToken(username: string, scope: 'read' | 'write', text: string, expires: string | undefined, env: Env) {
  return withPerson(username, env, async (em, person) => {
    if (person.deleteAfter) return { out: `"${person.username}" is deleted: an admin undoes the delete first (More → Users).`, code: 1 }
    if (person.disabledAt) return { out: `"${person.username}" is disabled: an admin enables them again first (More → Users).`, code: 1 }
    const name = tokenName(text)
    if (name === undefined) return { out: `The name must be 1 to ${tokenNameLength} characters.`, code: 1 }
    const end = askedEnd(expires)
    if ('problem' in end)
      return { out: end.problem === 'past' ? '--expires must be in the future.' : '--expires is a time with its zone, e.g. 2027-06-01T00:00:00Z.', code: 1 }
    const made = await addApiToken(em, person.id, { name, scope, expiresAt: end.end })
    if (!made) return { out: `"${person.username}" has ${maxApiTokens} API tokens already: revoke one first (api-tokens, revoke-token).`, code: 1 }
    const until = made.row.expiresAt ? `until ${made.row.expiresAt}` : 'until revoked'
    const note = `A ${scope} API token ${JSON.stringify(name)} for "${person.username}", ${until}. It is shown this once: keep it as safe as a password.`
    return { out: made.token, note, code: 0 }
  })
}

/**
 * api-tokens <username>: that person's API tokens that haven't ended, newest first (never a token), tab-separated; a
 * name as JSON, as everywhere here, so a tab or line break in it breaks no column or line.
 */
function listTokens(username: string, env: Env) {
  return withPerson(username, env, async (em, person) => {
    const rows = await apiTokensOf(em, person.id)
    if (!rows.length) return { out: `"${person.username}" has no API tokens.`, code: 0 }
    const lines = rows.map((row) =>
      [row.id, JSON.stringify(row.name), row.scope, row.createdAt, row.lastUsedAt ?? 'never', row.expiresAt ?? 'never'].join('\t'),
    )
    return { out: ['id\tname\tscope\tcreated\tlast used\texpires', ...lines].join('\n'), code: 0 }
  })
}

/** revoke-token <username> <id>: revokes that person's API token id names (only theirs). */
function revokeToken(username: string, id: string, env: Env) {
  return withPerson(username, env, async (em, person) => {
    const row = await revokeApiToken(em, person.id, id)
    if (!row) return { out: `"${person.username}" has no API token with the id "${id}".`, code: 1 }
    return { out: `Revoked the ${row.scope} API token ${JSON.stringify(row.name)} of "${person.username}".`, code: 0 }
  })
}

// Run as a script (not when a test imports it).
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const { out, note, code } = await runCli(process.argv.slice(2), process.env)
    if (note) console.error(note)
    ;(code === 0 ? console.log : console.error)(out)
    process.exitCode = code
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
}
