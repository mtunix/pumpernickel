// The server's messages in German (de-DE), the same shape as en.ts. Informal "du", short and plain like the English.
// Glossary: see client/i18n/de/index.ts (the same terms on both sides).
import type { ServerMessages } from './en.ts'

export const de: ServerMessages = {
  units: {
    and: 'und',
    perWeek: (unit) => `${unit}/Woche`,
  },
}
