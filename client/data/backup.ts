// The backup file of the app without a server, as the pages see it: who makes and reads it (standalone/backup.ts) is set
// by the app's entry, as the transport is (offline/http.ts). With a server there is none: its owner backs it up.

/** What a database holds, said in numbers. madeAt: when the backup file was made, if it says so. */
export type Contents = {
  madeAt?: string // ISO timestamp
  /** The first and the last day with something logged. */
  from?: string
  to?: string
  /** The days with something logged. */
  days: number
  sets: number
  entries: number
  weighIns: number
  /** The food country picked, whose foods the search has; the foods themselves are not in a backup. */
  foodCountry?: { code: string; name: string }
}

/**
 * Why a file can't be restored: no database of this app; its data is damaged; from a newer version of the app, or from
 * one too old; of several people; no room for it on this device (bytes: what it needs).
 */
export type Refusal = { refused: 'notABackup' | 'damaged' | 'newer' | 'older' } | { refused: 'people'; people: number } | { refused: 'noRoom'; bytes: number }

/**
 * A file that can be restored, and what it would replace (nothing said: that can't be read). fromServer: a server's
 * database, which lacks the newest entries if it was copied by itself while the server ran.
 */
export type Preview = { file: Contents; here?: Contents; fromServer?: boolean }

export type Backups = {
  /** The last backup, and how many days since have something logged; due: it is time for another (standalone/backup.ts). */
  state: () => Promise<{ madeAt?: string; newDays: number; due: boolean }>
  /** Makes the file; kept: to be called once the person has it. */
  make: () => Promise<{ file: File; kept: () => Promise<void> }>
  /** Reads and checks a file, and changes nothing. */
  look: (file: Blob) => Promise<Preview | Refusal>
  /** Puts the file's data in place of what is here; when it can't (a refusal, or it throws), all is as it was. */
  restore: (file: Blob) => Promise<Refusal | undefined>
}

let backups: Backups | undefined

/** Sets who makes the backups, before the app starts (standalone/main.tsx). */
export const setBackups = (next: Backups | undefined) => void (backups = next)

/** Who makes the backups; undefined with a server. */
export const getBackups = () => backups
