// Without a server: that this browser had data of someone else's before the person there is now (standalone/
// forget-before.ts notes it). After a restore that is as it should be. An app that is empty all the same has lost its
// data: the browser deleted the files and left localStorage, as Chromium does when a device runs out of room. (Safari and
// Firefox delete all of a site at once, as a person who clears it does: then there is nothing to tell it by.)
import { activePerson, storage } from './person.ts'

const key = 'data-before'

/** now: the person there is now. */
export const noteDataBefore = (now: string) => storage.set(key, now)

/** Whether there was other data here before that of the person shown. */
export const hadDataBefore = () => storage.get(key) !== null && storage.get(key) === activePerson()?.id
