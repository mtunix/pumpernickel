import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api } from '../common/api.ts'
import type { Meal } from './diary-types.ts'
import { useT } from '../i18n/index.ts'

/** The names of the four meals. Renaming changes no logged day (entries store the meal, not its name). */
export function MealNamesCard() {
  const [meals, setMeals] = useState<Meal[]>()
  const [message, setMessage] = useState('')
  const t = useT()
  const m = t.profile.meals

  useEffect(() => {
    api.get<Meal[]>('/api/meals').then(setMeals)
  }, [])

  if (!meals) return null

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setMeals(await api.put<Meal[]>('/api/meals', meals))
    setMessage(t.common.saved)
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
                onChange={(e) => (setMeals(meals.map((m) => (m.key === meal.key ? { ...m, name: e.target.value } : m))), setMessage(''))}
              />
            ))}
          </div>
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
