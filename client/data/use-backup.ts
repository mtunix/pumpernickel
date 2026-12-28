import { useEffect, useState } from 'react'
import { useWaits } from '../common/Together.tsx'
import { useBusy } from '../common/use-busy.ts'
import { useOnSynced } from '../offline/status.ts'
import { type Backups, getBackups } from './backup.ts'
import { handOver } from './hand-over.ts'

type Made = Awaited<ReturnType<Backups['make']>>

/** The last backup (state: none until known, nor with a server) and making another: the card on More → Data, the reminder. */
export function useBackup() {
  const [state, setState] = useState<Awaited<ReturnType<Backups['state']>>>()
  const [asked, setAsked] = useState(!getBackups()) // answered, or nobody to ask
  useWaits(!asked)
  const [made, setMade] = useState<Made>() // waits for a tap of its own (hand-over.ts)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  // (Without it there is no reminder and no date; making one says what is wrong.)
  const read = () =>
    void getBackups()
      ?.state()
      .then(setState, () => {})
      .then(() => setAsked(true))
  useEffect(read, [])
  useOnSynced(read)

  const save = () =>
    run(async () => {
      setError('')
      setSaved('')
      try {
        const next = made ?? (await getBackups()!.make())
        const outcome = await handOver(next.file)
        setMade(outcome === 'tapAgain' ? next : undefined)
        if (outcome !== 'given') return
        setSaved(next.file.name)
        await next.kept()
        read()
      } catch (e) {
        setError((e as Error).message)
      }
    })

  return { state, save, busy, saved, error, ready: !!made }
}
