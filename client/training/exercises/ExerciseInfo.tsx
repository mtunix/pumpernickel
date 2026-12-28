// What the library knows of an exercise: a figure doing it, how it is done, its muscles, its equipment and the next easier and harder
// variation, to open or to add with a tap. Opened from Add from library and Add an extra, and for an exercise of yours
// linked to the library from Exercises and from its card on Training.
import { useRef, useState } from 'react'
import { ArchiveRestore, Check, ChevronLeft, ChevronRight, Plus, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { variationsOf } from '../../../shared/training/library/families.ts'
import { stepOf } from '../../../shared/training/skills/graph.ts'
import type { LocalStarterExercise } from '../../../shared/training/starter/localized.ts'
import { useRoute } from '../../app/router.ts'
import { focusAfter } from '../../common/focus.ts'
import { useT } from '../../i18n/index.ts'
import { Figure } from '../figure/Figure.tsx'
import { openSkill } from '../skills/open-skill.ts'
import { skillName } from '../skills/skill-text.ts'
import { useHowTo } from './how-to.ts'
import { isNamedAsLibrary, libraryExercise, sameName, yoursOf } from './library.ts'
import { useMakeYours } from './yours.ts'
import type { Exercise } from '../types.ts'

type Info = {
  libraryId: string // of an exercise this version knows
  name?: string // what the person calls theirs; else the library's name
  have: Exercise[] // your exercises, archived ones too
  onAdded: () => void // a variation was added to them
}

/** A sheet over the page or over Add from library, which stay as they are underneath, with what is typed in them. */
export function ExerciseInfo({ open, onOpenChange, ...info }: Info & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="center" className="mx-auto max-h-[80dvh] max-w-xl gap-0 overflow-hidden outline-none" onOpenAutoFocus={focusSheet}>
        <InfoContent {...info} />
      </SheetContent>
    </Sheet>
  )
}

/**
 * What is in the sheet: only there while it is open. A variation opens in place of the exercise, and Back leads back the
 * way one came.
 */
function InfoContent(props: Info) {
  const all = useT()
  const t = all.exercises.info
  const [path, setPath] = useState([props.libraryId]) // from the one opened to the one shown
  const content = useRef<HTMLDivElement>(null)
  const make = useMakeYours(props.have, props.onAdded)
  const libraryId = path.at(-1)!
  const exercise = libraryExercise(libraryId)!
  const nameOf = (id: string) => (id === props.libraryId ? props.name : yoursOf(props.have, libraryExercise(id)!)?.name) ?? libraryExercise(id)!.name
  const name = nameOf(libraryId)
  const { yours, inUse, justMade, make: makeYours } = make.of(exercise)
  const facts = [
    [t.primary, exercise.primary.join(', ')],
    [t.secondary, exercise.secondary.join(', ')],
    [t.needs, exercise.needs.map((id) => t.equipment[id]).join(', ') || t.noEquipment],
    [t.counted, exercise.perSide && all.setup.library.perSide],
  ].filter(([, value]) => value)

  const go = (to: string[], focus: string) =>
    focusAfter(
      () => setPath(to),
      () => content.current?.querySelector<HTMLElement>(focus),
    )
  const back = () => go(path.slice(0, -1), `[data-variation="${libraryId}"]`)

  return (
    <div ref={content} className="contents">
      <div className="flex items-center gap-1 border-b px-4 pt-4 pb-3 pr-12">
        {path.length > 1 && (
          <Button data-back variant="ghost" size="icon" className="-my-2 -ml-2 shrink-0" aria-label={t.backTo(nameOf(path.at(-2)!))} onClick={back}>
            <ChevronLeft />
          </Button>
        )}
        <div className="min-w-0">
          <SheetTitle>{name}</SheetTitle>
          {!isNamedAsLibrary(libraryId, name) && <p className="text-xs text-muted-foreground">{all.exercises.library.in(exercise.name)}</p>}
          <SheetDescription className="sr-only">{t.description}</SheetDescription>
        </div>
      </div>
      <div key={libraryId} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <Figure libraryId={libraryId} name={name} />
        <HowToText libraryId={libraryId} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          {facts.map(([label, value]) => (
            <div key={label as string} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <SkillLink libraryId={libraryId} />
        {!inUse && (
          <Button
            variant="outline"
            className="h-11 shrink-0"
            onClick={() =>
              focusAfter(
                () => void makeYours(),
                () => content.current?.querySelector<HTMLElement>('[data-made]'),
              )
            }
          >
            {yours ? <ArchiveRestore /> : <Plus />} {yours ? all.exercises.archive.restoreName(yours.name) : t.addToYours}
          </Button>
        )}
        {justMade && (
          <p data-made role="status" tabIndex={-1} className="flex h-11 shrink-0 items-center justify-center gap-2 outline-none">
            <Check className="size-5 text-success" aria-hidden /> {t.yours(false)}
          </p>
        )}
        <Variations libraryId={libraryId} make={make} onOpen={(id) => go([...path, id], '[data-back]')} />
        {make.error && (
          <p role="alert" className="text-sm text-destructive">
            {make.error}
          </p>
        )}
      </div>
    </div>
  )
}

/** The skill it is a step of, to open; not on that skill's own page, nor in the first-run setup, which would end there. */
function SkillLink({ libraryId }: { libraryId: string }) {
  const t = useT().exercises.info
  const route = useRoute()
  const id = stepOf(libraryId)?.skill.id
  if (!id || route.skill === id || route.tab === 'welcome') return null
  return (
    <Button variant="outline" className="h-11 shrink-0 justify-between" onClick={() => openSkill(id)}>
      {t.partOf(skillName(id))} <ChevronRight className="text-muted-foreground" />
    </Button>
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
    <p className="min-h-24 shrink-0 text-[15px] leading-relaxed">
      {texts ? texts[libraryId] : <span className="text-muted-foreground">{all.common.loading}</span>}
    </p>
  )
}

/** The next easier and harder one of its family (families.ts), each to open; not one of yours yet, or archived: also to add or restore. */
function Variations({ libraryId, make, onOpen }: { libraryId: string; make: ReturnType<typeof useMakeYours>; onOpen: (libraryId: string) => void }) {
  const all = useT()
  const t = all.exercises.info
  const { easier, harder } = variationsOf(libraryId)
  const variations = [
    { label: t.easier, exercise: libraryExercise(easier) },
    { label: t.harder, exercise: libraryExercise(harder) },
  ].filter((variation): variation is { label: string; exercise: LocalStarterExercise } => !!variation.exercise)

  if (!variations.length) return null
  return (
    <ul aria-label={t.variations} className="divide-y rounded-lg border">
      {variations.map(({ label, exercise }) => {
        const { id, name } = exercise
        const { yours, inUse, make: makeYours } = make.of(exercise)
        return (
          <li key={id} className="flex min-h-12 items-center gap-3 pr-3">
            <button
              type="button"
              data-variation={id}
              aria-label={t.about(yours?.name ?? name)}
              className="flex min-w-0 flex-1 flex-col rounded-lg py-2 pl-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              onClick={() => onOpen(id)}
            >
              <span className="text-xs text-muted-foreground">{label}</span>
              <span className="underline decoration-muted-foreground/50 underline-offset-4">{name}</span>
              {yours && (
                <span className="text-xs text-muted-foreground">
                  {sameName(yours.name, name) ? t.yours(!inUse) : all.setup.library.yours(yours.name, !inUse)}
                </span>
              )}
            </button>
            {!inUse ? (
              <Button variant="outline" aria-label={yours ? all.exercises.archive.restoreName(yours.name) : all.setup.library.add(name)} onClick={makeYours}>
                {yours ? <ArchiveRestore /> : <Plus />} {yours ? all.exercises.archive.restore : all.common.add}
              </Button>
            ) : yours ? (
              <Check className="size-5 shrink-0 text-success" aria-hidden />
            ) : (
              <Check className="size-5 shrink-0 text-success" role="img" aria-label={t.yours(false)} />
            )}
          </li>
        )
      })}
    </ul>
  )
}
