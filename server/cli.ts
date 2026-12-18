// The command line, for whoever runs the server (README, "Security"; docs/reference.md, "Accounts and sign-in"):
//   node server/cli.ts login-link <username>
// prints a sign-in link for that person: it works once, within 15 minutes, also with PASSWORD_LOGIN=false (for
// someone without a password, or who forgot it: signed in by the link, they may set a new one without the old one).
// It reads the same environment as the server (DATABASE_URL or DB_PATH, AUTH, PUBLIC_URL) and may run while the
// server runs. The link is printed here only, never in the server's log.
//   node server/cli.ts backup <file>
// writes a copy of training.db (SQLite) to file, which must not exist yet, also while the server runs (backup.ts;
// README, "Data and backups"). PostgreSQL is backed up with pg_dump.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createLink, linkLifetimeMs } from './auth/links.ts'
import { normalUsername } from './auth/passwords.ts'
import { linkBase } from './auth/setup.ts'
import { authSettings } from './auth/settings.ts'
import { backupSqlite, BackupRefused } from './platform/backup.ts'
import { openDatabase } from './db.ts'
import { databaseConfig } from './platform/orm.ts'
import { User } from './platform/users.ts'

const usage = 'Usage: node server/cli.ts login-link <username>\n       node server/cli.ts backup <file>'

type Result = { out: string; code: number }

/** Runs the command args (process.argv after the script) with env; what to print, and the exit code. */
export async function runCli(args: string[], env: Record<string, string | undefined>): Promise<Result> {
  const [command, argument, ...rest] = args
  if (!argument || rest.length > 0) return { out: usage, code: 2 }
  if (command === 'login-link') return loginLink(argument, env)
  if (command === 'backup') return backup(argument, env)
  return { out: usage, code: 2 }
}

/** backup <file>: a copy of the SQLite file the server uses (backup.ts). */
async function backup(file: string, env: Record<string, string | undefined>): Promise<Result> {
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

/** login-link <username>: a sign-in link for that person. */
async function loginLink(username: string, env: Record<string, string | undefined>): Promise<Result> {
  const auth = authSettings(env)
  if (auth.mode === 'none') return { out: 'AUTH=none: nobody signs in, so there are no sign-in links.', code: 1 }
  if (auth.mode === 'header') return { out: 'AUTH=header: the proxy in front signs people in, so there are no sign-in links.', code: 1 }
  const orm = await openDatabase(databaseConfig(env))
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

// Run as a script (not when a test imports it).
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const { out, code } = await runCli(process.argv.slice(2), process.env)
    ;(code === 0 ? console.log : console.error)(out)
    process.exitCode = code
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
}
