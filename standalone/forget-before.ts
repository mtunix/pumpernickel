// What the client keeps on the device, it keeps per person (client/common/person.ts), and here there is only one. After a
// restore that is someone new (backup.ts), and what was kept of the person before goes: by their id, which each page
// notes when it shows someone else than it did, until it is done. A page closed too early leaves the note to the next
// start. Nothing is looked for by its name's form: the address may be shared with other sites, and so the storage.
import { activePerson, storage } from '../client/common/person.ts'
import { noteDataBefore } from '../client/common/data-before.ts'
import { deleteDataOf, onDataShown } from '../client/offline/person-data.ts'

/** The ids whose data is still to be deleted, separated by spaces. */
const noteKey = 'people-before'
const noted = () => (storage.get(noteKey) ?? '').split(' ').filter(Boolean)
const note = (ids: string[]) => storage.set(noteKey, ids.length ? ids.join(' ') : null)

/** To be called before the app starts: from then on the person shown before, or by the last page, is forgotten. */
export function forgetBefore() {
  let shown = activePerson()?.id // (as the last page left it)
  onDataShown(() => {
    const now = activePerson()?.id
    if (shown && now && shown !== now) {
      note([...new Set([...noted(), shown])])
      noteDataBefore(now)
    }
    shown = now ?? shown
    void forget(now)
  })
}

async function forget(now: string | undefined) {
  for (const id of noted()) {
    if (id !== now) await deleteDataOf(id)
    note(noted().filter((other) => other !== id))
  }
}
