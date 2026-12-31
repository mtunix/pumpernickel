import { useEffect, useRef, useState } from 'react'
import { Archive, ArchiveRestore, Pencil, Plus } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { api } from '../../common/api.ts'
import { useFocusWhenRowGoes, useRowForm } from '../../common/focus.ts'
import { usePageData } from '../../common/page-data.ts'

type ArchivableRow = { id: number; name: string; archived: boolean }

type Texts = {
  title: string
  description: string
  empty: string
  list: string
  edit: (name: string) => string
  archiveName: (name: string) => string
  archived: string
  restore: string
  restoreName: (name: string) => string
  add: string
}

/** What a row's form is given besides its row: whether its save is on its way, and what its buttons do. */
export type FormActions<Input> = { busy: boolean; onSave: (input: Input) => void; onCancel: () => void }

/**
 * A card of things that are archived and restored, never deleted (the bands, the gyms): those in use, the archived ones
 * under them, a form in place to add and change one, the reason when a change is refused, and where the focus goes.
 * `url` lists them and takes a new one (POST); `url`/:id takes a change (PUT: the whole input with `archived`). Changes
 * need a connection.
 */
export function ArchivableCard<Row extends ArchivableRow, Input extends object>({
  url,
  texts: t,
  line,
  form,
  addFirst = false,
  reloadRefused = false,
  lowRows = false,
}: {
  url: string
  texts: Texts
  /** A row in one line, before its buttons. */
  line: (row: Row) => React.ReactNode
  /** The form of a row, as loaded last (it may change while the form is open), or of a new one. It takes the focus itself. */
  form: (row: Row | undefined, actions: FormActions<Input>) => React.ReactNode
  /** Open the form for a new one once loaded, if none is in use. */
  addFirst?: boolean
  /** Load again after a refused change too, for a form that takes in what changed elsewhere. */
  reloadRefused?: boolean
  /** Lines of text only: the buttons, taller than those, don't stretch the rows. */
  lowRows?: boolean
}) {
  const { data: rows, reload } = usePageData<Row[]>(url)
  const { editing, open, close, busy, run, list, addButton } = useRowForm<Row>()
  const archive = useRef<HTMLUListElement>(null)
  const goesToArchive = useFocusWhenRowGoes(list, () => addButton.current)
  const goesFromArchive = useFocusWhenRowGoes(archive, () => addButton.current)
  const [error, setError] = useState('')

  const loaded = rows !== undefined
  useEffect(() => {
    if (addFirst && loaded && rows.every((row) => row.archived)) open('new')
  }, [addFirst, loaded])

  /** Sends a change, then shows the rows as the server has them; false (and why) when it was refused. */
  async function send(change: Promise<unknown>) {
    try {
      await change
      setError('')
      reload()
      return true
    } catch (e) {
      setError((e as Error).message)
      if (reloadRefused) reload()
      return false
    }
  }

  const save = (input: Input) =>
    run(async () => {
      const saved = await send(editing === 'new' || !editing ? api.post(url, input) : api.put(`${url}/${editing.id}`, { ...input, archived: editing.archived }))
      if (saved) close()
    })

  function setArchived(row: Row, archived: boolean) {
    if (archived) goesToArchive(row.id)
    else goesFromArchive(row.id)
    void send(api.put(`${url}/${row.id}`, { ...row, archived }))
  }

  const active = rows?.filter((row) => !row.archived) ?? []
  const archived = rows?.filter((row) => row.archived) ?? []
  const actions = { busy, onSave: save, onCancel: close }
  const rowButton = cn('text-muted-foreground', lowRows && '-my-1')

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {rows && active.length === 0 && editing !== 'new' && <p className="text-sm text-muted-foreground">{t.empty}</p>}
        {active.length > 0 && (
          <ul ref={list} aria-label={t.list} className="flex flex-col">
            {active.map((row) =>
              editing !== 'new' && editing?.id === row.id ? (
                <li key={row.id} className="border-t py-2 first:border-t-0 first:pt-0">
                  {form(row, actions)}
                </li>
              ) : (
                <li key={row.id} aria-label={row.name} className="flex items-center gap-2 border-t py-2 first:border-t-0 first:pt-0">
                  {line(row)}
                  <Button variant="ghost" size="icon-sm" className={rowButton} aria-label={t.edit(row.name)} data-edit={row.id} onClick={() => open(row)}>
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className={rowButton}
                    aria-label={t.archiveName(row.name)}
                    data-goes={row.id}
                    onClick={() => setArchived(row, true)}
                  >
                    <Archive />
                  </Button>
                </li>
              ),
            )}
          </ul>
        )}
        {editing === 'new' && form(undefined, actions)}
        {archived.length > 0 && (
          <div className="flex flex-col gap-1 border-t pt-3">
            <h3 className="text-sm font-medium text-muted-foreground">{t.archived}</h3>
            <ul ref={archive} aria-label={t.archived} className="flex flex-col gap-1">
              {archived.map((row) => (
                <li key={row.id} aria-label={row.name} className="flex items-center gap-2 text-muted-foreground">
                  {line(row)}
                  <Button variant="ghost" size="sm" aria-label={t.restoreName(row.name)} data-goes={row.id} onClick={() => setArchived(row, false)}>
                    <ArchiveRestore /> {t.restore}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
      {editing !== 'new' && (
        <CardFooter className="border-t bg-muted/50 py-3">
          <Button ref={addButton} variant="outline" onClick={() => open('new')}>
            <Plus /> {t.add}
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}
