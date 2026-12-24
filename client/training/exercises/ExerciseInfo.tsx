// What the library knows of an exercise: how it is done, its muscles and its equipment. Opened from Add from library,
// and for an exercise of yours linked to the library from Exercises and from its card on Training.
import { useRef } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { localStarter } from '../../../shared/training/starter/localized.ts'
import { useT } from '../../i18n/index.ts'
import { useHowTo } from './how-to.ts'
import { isNamedAsLibrary, libraryName } from './library.ts'

type Info = {
  libraryId: string // of an exercise this version knows
  name?: string // what the person calls theirs; else the library's name
}

/** A sheet over the page or over Add from library, which stay as they are underneath, with what is typed in them. */
export function ExerciseInfo({ open, onOpenChange, ...info }: Info & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const opener = useRef<Element | null>(null) // what gets the focus back
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="center"
        className="mx-auto max-h-[80dvh] max-w-xl gap-0 overflow-hidden outline-none"
        onOpenAutoFocus={(event) => {
          opener.current = document.activeElement
          focusSheet(event)
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true })
        }}
      >
        <InfoContent {...info} />
      </SheetContent>
    </Sheet>
  )
}

/** What is in the sheet: only there while it is open. */
function InfoContent({ libraryId, name }: Info) {
  const all = useT()
  const t = all.exercises.info
  const exercise = localStarter().exercises.find(({ id }) => id === libraryId)!
  const facts = [
    [t.primary, exercise.primary.join(', ')],
    [t.secondary, exercise.secondary.join(', ')],
    [t.needs, exercise.needs.map((id) => t.equipment[id]).join(', ') || t.noEquipment],
    [t.counted, exercise.perSide && all.setup.library.perSide],
  ].filter(([, value]) => value)
  return (
    <>
      <div className="border-b px-4 pt-4 pb-3 pr-12">
        <SheetTitle>{name ?? exercise.name}</SheetTitle>
        {name && !isNamedAsLibrary(libraryId, name) && <p className="text-xs text-muted-foreground">{all.exercises.library.in(libraryName(libraryId)!)}</p>}
        <SheetDescription className="sr-only">{t.description}</SheetDescription>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <HowToText libraryId={libraryId} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          {facts.map(([label, value]) => (
            <div key={label as string} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  )
}

/** The how-to, once its texts are loaded; when they can't be (offline and never cached), that and a way to ask again. */
function HowToText({ libraryId }: { libraryId: string }) {
  const all = useT()
  const { texts, retry } = useHowTo()
  if (texts === null)
    return (
      <div role="status" className="flex flex-col items-start gap-2 text-muted-foreground">
        <p>{all.exercises.info.notLoaded}</p>
        <Button variant="outline" size="sm" onClick={retry}>
          <RotateCcw /> {all.common.retry}
        </Button>
      </div>
    )
  return (
    <p className="min-h-24 text-[15px] leading-relaxed">{texts ? texts[libraryId] : <span className="text-muted-foreground">{all.common.loading}</span>}</p>
  )
}
