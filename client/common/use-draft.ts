import { useEffect, useReducer, useRef, useState } from 'react'
import { useOnClosing } from './on-closing.ts'
import { sameActivePerson } from './person.ts'

/**
 * A value sent: shown in place of the saved one until that says it. before: what was saved as it was sent. taken: it is
 * saved, as far as the page shows it or the server answered; `over` is what was saved then, and any other value is newer.
 */
type Sent<V> = { value: V; before: V; taken?: { over: V } }

type TextKey<T> = { [K in keyof T]: T[K] extends string ? K : never }[keyof T] & string

export type DraftOptions<T> = {
  /** Whether what is typed can be saved. If not, leaving the field saves nothing and keeps the text, for the field to mark. */
  valid?: (row: T) => boolean
  /** The row as it is to be saved: trimmed, or with a saved value back in place of one that makes no sense. */
  tidy?: (row: T, saved: T) => T
}

/**
 * The fields of one row that are typed first and saved when a field is left, laid over what is saved (`saved`: plain
 * values, a number as its text). A row of its own per thing: key the component by its id.
 *
 * - A field nobody typed in shows what is saved, also when that changes elsewhere.
 * - Reading again never takes away what is typed.
 * - Only a field whose text differs from the saved one saves: a tap into it and out sends nothing.
 * - It is saved when the field is left, and also when the page goes without that: unmounted (the back button), closed,
 *   or the app put in the background. Not once someone else uses the app: it would be saved as theirs.
 * - save gets the whole row as it shows, so a field never sends an old value of the one saved just before it. One save
 *   waits for the one before.
 * - save answers false when refused (the page says why): the field shows what is saved again, unless typed in since.
 * - The page may show a value sent as saved before the answer, and change it then itself (another exercise in a plan
 *   entry's place empties its reps): its change shows, not the value on its way.
 */
export function useDraft<T extends object>(saved: T, save: (row: T) => Promise<boolean | void> | void, options: DraftOptions<T> = {}) {
  const [, render] = useReducer((renders: number) => renders + 1, 0)
  const [stillTheirs] = useState(sameActivePerson)
  const latest = useRef({ saved, save, options })
  latest.current = { saved, save, options }
  const draft = useRef<{ typed: Partial<T>; sent: { [K in keyof T]?: Sent<T[K]> }; saving: boolean; again: boolean }>({
    typed: {},
    sent: {},
    saving: false,
    again: false,
  })

  /** What the server has as far as known: a value sent, until what is saved changes after it was saved. */
  function known(): T {
    const { saved } = latest.current
    const { sent } = draft.current
    const row = { ...saved }
    for (const key in sent) {
      const { value, before, taken } = sent[key]!
      if (taken && !Object.is(saved[key], taken.over)) delete sent[key]
      // (saved already as it was sent: an older answer, read before the change it takes back)
      else if (!taken && Object.is(saved[key], value) && !Object.is(before, value)) sent[key]!.taken = { over: value }
      else row[key] = value
    }
    return row
  }

  function change(typed: Partial<T>) {
    draft.current.typed = { ...draft.current.typed, ...typed }
    render()
  }

  /** Saves what is typed. closing: the page may be gone before the save under way is answered, so it isn't waited for. */
  async function leave({ closing = false } = {}) {
    const { typed, sent, saving } = draft.current
    const { saved, save, options } = latest.current
    const typedKeys = Object.keys(typed) as (keyof T)[]
    if (!typedKeys.length || !stillTheirs()) return
    if (saving && !closing) return void (draft.current.again = true)
    const before = known()
    const shown = { ...before, ...typed }
    if (options.valid && !options.valid(shown)) return
    const row = options.tidy ? options.tidy(shown, saved) : shown
    const changed = typedKeys.filter((key) => !Object.is(row[key], before[key]))
    draft.current.typed = {}
    if (!changed.length) return render()

    const sentBefore = { ...sent }
    for (const key of changed) sent[key] = { value: row[key], before: saved[key] }
    const sentNow = { ...sent }
    draft.current.saving = true
    render()
    const taken = (await save(row)) !== false
    draft.current.saving = false
    for (const key of changed) {
      if (sent[key] !== sentNow[key]) continue // sent again since
      if (taken) sent[key]!.taken ??= { over: latest.current.saved[key] }
      else if (sentBefore[key]) sent[key] = sentBefore[key]
      else delete sent[key]
    }
    render()
    if (!draft.current.again) return
    draft.current.again = false
    void leave()
  }

  /** Changes and saves at once: a switch, a choice. */
  function set(value: Partial<T>) {
    change(value)
    void leave()
  }

  useOnClosing(() => void leave({ closing: true }))
  useEffect(() => () => void leave(), [])

  const values: T = { ...known(), ...draft.current.typed }
  return {
    /** The row as it shows. */
    values,
    change,
    set,
    leave: () => void leave(),
    /** What a text field needs. */
    field: (key: TextKey<T>) => ({
      value: values[key] as string,
      onChange: (event: { target: { value: string } }) => change({ [key]: event.target.value } as Partial<T>),
      onBlur: () => void leave(),
    }),
  }
}
