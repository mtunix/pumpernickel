// The page's side of the backups (backup.ts): what the client's pages ask (client/data/backup.ts), as calls to the
// worker. What is written into a file's name here is read by people only.
import type { Backups } from '../client/data/backup.ts'
import { localDate } from '../shared/dates.ts'
import type { Calls } from './calls.ts'

type Call = <N extends Exclude<keyof Calls, 'close'>>(name: N, input: Calls[N]['input']) => Promise<Calls[N]['output']>

const nameOf = (what: string, date = new Date()) => `pumpernickel-${what}${localDate(date)}.db`

/** bytes as a file of a database (no browser knows a better type for one). */
export const databaseFileOf = (bytes: BlobPart, what = '') => new File([bytes], nameOf(what), { type: 'application/octet-stream' })

export const backupsOver = (call: Call): Backups => ({
  state: () => call('backupState', null),
  async make() {
    const { file, madeAt, person } = await call('backup', null)
    return { file: databaseFileOf(file), kept: async () => void (await call('backupKept', { madeAt, person })) }
  },
  look: (file) => call('lookAtBackup', file),
  restore: async (file) => (await call('restoreBackup', { file, id: crypto.randomUUID() })) ?? undefined,
})
