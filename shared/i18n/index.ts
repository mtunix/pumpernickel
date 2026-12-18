// The server's words: error messages the client shows, reminder texts (ntfy), default meal names and the like.
// en.ts is the source of truth; de.ts has the same shape (tsc fails when a German text is missing). t() picks the
// language of the locale now (locale.ts): the request's on the server, the app's setting when the client runs shared
// code. Starter content (training/starter/) has its own translations, as it is data once added.
import { currentLocale, type Language, languageOf } from '../locale.ts'
import { de } from './de.ts'
import { en, type ServerMessages } from './en.ts'

export type { ServerMessages }

export const serverMessages: Record<Language, ServerMessages> = { en, de }

/** The server's messages in the language now. */
export const t = (): ServerMessages => serverMessages[languageOf(currentLocale())]
