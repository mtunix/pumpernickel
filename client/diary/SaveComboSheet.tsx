import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { useBusy } from '../common/use-busy.ts'
import { useT } from '../i18n/index.ts'
import type { Meal } from './diary-types.ts'

/** "Save as combo": a name for the foods of a meal (quick adds are left out). onSave answers an error message or nothing. */
export function SaveComboSheet(props: { meal?: Meal; onClose: () => void; onSave: (name: string) => Promise<string | undefined> }) {
  const t = useT()
  const [name, setName] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, run] = useBusy()

  useEffect(() => {
    if (props.meal) {
      setName(props.meal.name)
      setProblem('')
    }
  }, [props.meal])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    void run(async () => setProblem((await props.onSave(name.trim())) ?? ''))
  }

  return (
    <Sheet open={props.meal !== undefined} onOpenChange={(open) => !open && props.onClose()}>
      <SheetContent side="bottom" className="mx-auto max-w-xl pb-[env(safe-area-inset-bottom)] sm:rounded-t-xl">
        <div className="border-b px-4 py-3 pr-12">
          <SheetTitle>{t.diary.saveCombo.title}</SheetTitle>
          <SheetDescription>{t.diary.saveCombo.description(props.meal?.name ?? '')}</SheetDescription>
        </div>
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
      </SheetContent>
    </Sheet>
  )
}
