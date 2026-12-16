// The server's messages in English (en-GB and en-US): the source of truth for their shape (de.ts must match it).
// Plain strings, or small functions for numbers and names. Grouped by the module that uses them.

export const en = {
  units: {
    /** "20 and 400 kg": the two limits of a range in a message ("between … and …"). */
    and: 'and',
    /** "kg/week" */
    perWeek: (unit: string) => `${unit}/week`,
  },
}

export type ServerMessages = typeof en
