// What is typed on Profile & targets (ProfilePage.tsx) and not saved yet. It belongs to the person at the app, not to the
// page: left by the bottom bar, the page shows it again on the way back, and a save on its way is the draft's,
// whichever page is there when it is answered. Only the fields changed are kept, so a version saved elsewhere meanwhile
// shows in all others.
import { useSyncExternalStore } from 'react'
import { keptOfPerson } from '../common/person.ts'
import type { UnitSystem } from '../common/units.ts'
import { withoutSent } from '../common/unsaved.ts'
import type { Form } from './profile-form.ts'

type Typed = { units: UnitSystem; fields: Partial<Form> }
type Sent = { units: UnitSystem; form: Form; chosenDate?: string }

export type Draft = {
  /** The fields that differ from what is saved, in the units they were typed in. */
  typed?: Typed
  /** The date the settings are to apply from, unless that is today (a new day moves on by itself). */
  chosenDate?: string
  /** Sent, and not answered yet. */
  saving?: Sent
  /** Saved so, and the settings not read again since: until then the form shows it from `typed`. */
  saved?: Sent
}

let draft: Draft = {}
keptOfPerson(() => (draft = {}))
const listeners = new Set<() => void>()

function change(changed: Partial<Draft>) {
  draft = { ...draft, ...changed }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const useProfileDraft = () => useSyncExternalStore(subscribe, () => draft)

/** What is typed without what was sent, if anything: typed since, it isn't saved. */
function typedSince(sent: Sent): Typed | undefined {
  const { typed } = draft
  if (!typed || typed.units !== sent.units) return typed
  const fields = withoutSent(typed.fields, sent.form)
  return Object.keys(fields).length ? { ...typed, fields } : undefined
}

/** The form: the settings in force (`stored`) with what is typed over them, and whether that is still to be saved. */
export function withDraft({ typed, saved }: Draft, stored: Form, units: UnitSystem) {
  const fields: Partial<Form> = typed?.units === units ? typed.fields : {}
  const form: Form = { ...stored, ...fields }
  const known = saved?.units === units ? saved.form : stored
  return { form, changed: (Object.keys(fields) as (keyof Form)[]).some((key) => form[key] !== (known[key] ?? '')) }
}

/**
 * A field is typed in. Typed back to what is stored it is no change, and follows a version saved elsewhere again; but
 * not while other values are on their way or not read again yet: then what is stored is about to be another.
 */
export function typeField(key: keyof Form, value: string, stored: Form, units: UnitSystem) {
  const { [key]: _, ...others } = draft.typed?.units === units ? draft.typed.fields : ({} as Partial<Form>)
  const same = !draft.saving && !draft.saved && value === stored[key]
  change({ typed: { units, fields: same ? others : { ...others, [key]: value } } })
}

export const chooseDate = (date: string, today: string) => change({ chosenDate: date === today ? undefined : date })

/** Back to what is saved, or is being saved. */
export function discardDraft() {
  const sent = draft.saving ?? draft.saved
  change({ typed: sent && { units: sent.units, fields: sent.form }, chosenDate: draft.saving?.chosenDate })
}

/** The form is sent: `request` says whether it was saved. What is typed until then stays unsaved, with its date. */
export async function saveDraft(form: Form, units: UnitSystem, request: Promise<boolean>) {
  const saving: Sent = { units, form, chosenDate: draft.chosenDate }
  change({ saving })
  const done = await request
  if (draft.saving !== saving) return done // (sent again since, or someone else is at the app now)
  if (!done) change({ saving: undefined })
  else change({ saving: undefined, saved: saving, chosenDate: typedSince(saving) || draft.chosenDate !== saving.chosenDate ? draft.chosenDate : undefined })
  return done
}

/** The settings were read (again): what was saved shows from them now. */
export function settingsRead() {
  if (draft.saved) change({ typed: typedSince(draft.saved), saved: undefined })
}
