import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { useBusy } from '../common/use-busy.ts'
import { useT } from '../i18n/index.ts'
import type { Meal } from './diary-types.ts'

type OnSave = (name: string) => Promise<string | undefined>

/** "Save as combo": a name for the foods of a meal (quick adds are left out). onSave answers an error message or nothing. */
export function SaveComboSheet(props: { meal?: Meal; onClose: () => void; onSave: OnSave }) {
  const t = useT()
  return (
    <Sheet open={props.meal !== undefined} onOpenChange={(open) => !open && props.onClose()}>
      <SheetContent side="bottom" className="mx-auto max-w-xl pb-[env(safe-area-inset-bottom)] sm:rounded-t-xl">
        <div className="border-b px-4 py-3 pr-12">
          <SheetTitle>{t.diary.saveCombo.title}</SheetTitle>
          <SheetDescription>{t.diary.saveCombo.description(props.meal?.name ?? '')}</SheetDescription>
        </div>
        {props.meal && <ComboNameForm meal={props.meal} onSave={props.onSave} />}
      </SheetContent>
    </Sheet>
  )
}

/** (Its own component, so that each opening starts with the meal's name, and doesn't wait for a save of the one before.) */
function ComboNameForm(props: { meal: Meal; onSave: OnSave }) {
  const t = useT()
  const [name, setName] = useState(props.meal.name)
  const [problem, setProblem] = useState('')
  const [busy, run] = useBusy()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    void run(async () => setProblem((await props.onSave(name.trim())) ?? ''))
  }

  return (
    <form className="flex flex-col gap-3 px-4 pb-4" onSubmit={submit} aria-label={t.diary.saveCombo.title}>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t.common.name}</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <Button type="submit" size="lg" className="h-11 text-base" disabled={busy}>
        {t.diary.saveCombo.submit}
      </Button>
    </form>
  )
}
