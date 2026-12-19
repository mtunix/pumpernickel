import { useState } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import type { Meal } from './diary-types.ts'
import { useT } from '../i18n/index.ts'

/** The names of the four meals. Renaming changes no logged day (entries store the meal, not its name). */
export function MealNamesCard() {
  const read = usePageData<Meal[]>('/api/meals')
  // The names as typed here (no base: until saved), then as saved (until read again): shown over what was read.
  const [changed, setChanged] = useState<{ meals: Meal[]; base?: Meal[] }>()
  const [message, setMessage] = useState('')
  const t = useT()
  const m = t.profile.meals
  const meals = changed && (!changed.base || changed.base === read.data) ? changed.meals : read.data

  if (!meals) return null

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    let saved: Meal[] | undefined
    const ok = await read.save(
      api.put<Meal[]>('/api/meals', meals).then((answer) => (saved = answer)),
      { reload: false },
    )
    if (ok) setChanged({ meals: saved!, base: read.data })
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
                onChange={(e) => (setChanged({ meals: meals.map((m) => (m.key === meal.key ? { ...m, name: e.target.value } : m)) }), setMessage(''))}
              />
            ))}
          </div>
          {read.error && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertDescription>{read.error}</AlertDescription>
            </Alert>
          )}
          {message && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-success">
              <CircleCheck className="size-4" aria-hidden /> {message}
            </p>
          )}
          <Button type="submit" variant="outline" className="self-start">
            {m.save}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
