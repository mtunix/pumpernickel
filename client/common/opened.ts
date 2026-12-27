import { useState } from 'react'

/**
 * What is open of a page's sheets or forms (the entry being changed, true for a form without a thing of its own), how
 * to open one, and how to close it. `close` closes only what was open when the component rendered it: called once a save
 * is answered, it leaves alone what was opened meanwhile, with what is typed there (the same thing opened again too).
 */
export function useOpened<Thing>() {
  const [opened, setOpened] = useState<{ thing: Thing }>()
  const open = (thing: Thing) => setOpened({ thing })
  const close = () => setOpened((now) => (now === opened ? undefined : now))
  return [opened?.thing, open, close] as const
}
