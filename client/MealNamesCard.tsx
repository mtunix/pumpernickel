import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api } from './api.ts'
import type { Meal } from './diary-types.ts'

/** The names of the four meals. Renaming changes no logged day (entries store the meal, not its name). */
export function MealNamesCard() {
  const [meals, setMeals] = useState<Meal[]>()
  const [message, setMessage] = useState('')

  useEffect(() => {
    api.get<Meal[]>('/api/meals').then(setMeals)
  }, [])

  if (!meals) return null

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setMeals(await api.put<Meal[]>('/api/meals', meals))
    setMessage('Saved.')
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Meals</h2>
        <CardDescription>The four meals of a day. An empty name goes back to the default.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="flex flex-col gap-3" onSubmit={submit} aria-label="Meal names">
          <div className="grid grid-cols-2 gap-3">
            {meals.map((meal, i) => (
              <Input
                key={meal.key}
                aria-label={`Name of meal ${i + 1}`}
                value={meal.name}
                onChange={(e) => (setMeals(meals.map((m) => (m.key === meal.key ? { ...m, name: e.target.value } : m))), setMessage(''))}
              />
            ))}
          </div>
          {message && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-primary">
              <CircleCheck className="size-4" aria-hidden /> {message}
            </p>
          )}
          <Button type="submit" variant="outline" className="self-start">
            Save meal names
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
