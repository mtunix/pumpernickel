import { useState } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { withoutSent } from '../common/unsaved.ts'
import type { Meal, MealKey } from './diary-types.ts'
import { useT } from '../i18n/index.ts'

/** The names of the four meals. Renaming changes no logged day (entries store the meal, not its name). */
export function MealNamesCard() {
  const read = usePageData<Meal[]>('/api/meals')
  const [answered, setAnswered] = useState<{ base?: Meal[]; meals: Meal[] }>() // as saved here, until read again
  const [typed, setTyped] = useState<Partial<Record<MealKey, string>>>({}) // not saved yet: shown over them
  const [message, setMessage] = useState('')
  const t = useT()
  const m = t.settings.meals
  const stored = answered && answered.base === read.data ? answered.meals : read.data

  if (!stored) return null
  const meals = stored.map((meal) => ({ ...meal, name: typed[meal.key] ?? meal.name }))
  const unsaved = meals.some((meal, i) => meal.name !== stored[i].name)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    let saved: Meal[] | undefined
    const ok = await read.save(
      api.put<Meal[]>('/api/meals', meals).then((answer) => (saved = answer)),
      { reload: false },
    )
    if (ok) {
      setAnswered({ base: read.data, meals: saved! })
      setTyped((typed) => withoutSent(typed, Object.fromEntries(meals.map((meal) => [meal.key, meal.name]))))
    }
    setMessage(ok ? t.common.saved : '')
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{m.title}</h2>
        <CardDescription>{m.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={submit} aria-label={m.form}>
          <div className="grid grid-cols-2 gap-3">
            {meals.map((meal, i) => (
              <Input
                key={meal.key}
                aria-label={m.name(i + 1)}
                value={meal.name}
                onChange={(e) => (setTyped({ ...typed, [meal.key]: e.target.value }), setMessage(''))}
              />
            ))}
          </div>
          {read.error && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertDescription>{read.error}</AlertDescription>
            </Alert>
          )}
          {message && !unsaved && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-success">
              <CircleCheck className="size-4" aria-hidden /> {message}
            </p>
          )}
          <Button type="submit" className="self-start" disabled={!unsaved}>
            {m.save}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
