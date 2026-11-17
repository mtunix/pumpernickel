// GET /api/energy/:date — everything the Today overview shows: target, eaten, left, macros, week, weight, activities.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { dayActivities } from './activities/activities.ts'
import { profileOn, weightOn } from './body.ts'
import { isDate, weekOf } from './dates.ts'
import { eatenByDate, type Nutrients } from './eaten.ts'
import { goalForecast } from './goal.ts'
import { ageOn, bmr, dailyDeficit, dayTarget, macroTargets, nutrientTargets } from './energy.ts'

const round = (value: number) => Math.round(value)
const round1 = (value: number) => Math.round(value * 10) / 10

export function roundNutrients(eaten: Nutrients): Nutrients {
  return {
    kcal: round(eaten.kcal),
    protein: round(eaten.protein),
    carbs: round(eaten.carbs),
    fat: round(eaten.fat),
    fibre: round(eaten.fibre),
    sugar: round(eaten.sugar),
    saturatedFat: round(eaten.saturatedFat),
    salt: round1(eaten.salt),
  }
}

/** The day's numbers with the settings and weight in force on that day; missing says what is needed first. */
export function dayEnergy(db: DatabaseSync, date: string) {
  const profile = profileOn(db, date)
  const weight = weightOn(db, date)
  const activities = dayActivities(db, date, weight?.kg)
  if (!profile || !weight) {
    const missing = [...(profile ? [] : ['profile' as const]), ...(weight ? [] : ['weight' as const])]
    return { ready: false as const, date, missing, weight: weight ?? null, activities }
  }
  const kg = weight.kg
  const bmrKcal = bmr({ sex: profile.sex, kg, heightCm: profile.heightCm, age: ageOn(profile.birthDate, date) })
  const adaptive = profile.tdeeMode === 'adaptive' && profile.adaptiveBaseKcal !== null
  const base = adaptive ? profile.adaptiveBaseKcal! : bmrKcal * profile.pal
  const deficit = dailyDeficit(profile, kg)
  const activityKcal = activities.reduce((sum, activity) => sum + (activity.kcal ?? 0), 0)
  const target = dayTarget({ base, deficit, activityKcal, activityShare: profile.activityShare })
  return { ready: true as const, date, profile, weight, activities, bmr: bmrKcal, adaptive, base, deficit, activityKcal, target }
}

export function registerEnergyRoutes(app: Express, db: DatabaseSync) {
  app.get('/api/energy/:date', (req, res) => {
    const { date } = req.params
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    const day = dayEnergy(db, date)
    const activities = day.activities.map((a) => ({ ...a, kcal: a.kcal === null ? null : round(a.kcal) }))
    if (!day.ready) return res.json({ ...day, activities })

    const { start, end } = weekOf(date)
    const eatenInWeek = eatenByDate(db, start, end)
    const eaten = eatenInWeek.find((d) => d.date === date)!
    const weekDays = eatenInWeek.map((d) => {
      const other = d.date === date ? day : dayEnergy(db, d.date)
      return { date: d.date, target: other.ready ? round(other.target) : null, eaten: round(d.kcal) }
    })
    const weekTarget = weekDays.reduce((sum, d) => sum + (d.target ?? 0), 0)
    const weekEaten = weekDays.reduce((sum, d) => sum + d.eaten, 0)
    const macros = macroTargets(day.profile, day.target, day.weight.kg)
    const nutrients = nutrientTargets(day.profile, day.target)

    res.json({
      ready: true,
      date,
      profileValidFrom: day.profile.validFrom,
      weight: day.weight,
      goalWeight: goalForecast(db, date),
      bmr: round(day.bmr),
      tdeeSource: day.adaptive ? 'adaptive' : 'formula',
      pal: day.profile.pal,
      base: round(day.base),
      deficit: round(day.deficit),
      activities,
      activityKcal: round(day.activityKcal),
      activityShare: day.profile.activityShare,
      creditedActivityKcal: round(day.activityKcal * day.profile.activityShare),
      target: round(day.target),
      eaten: roundNutrients(eaten),
      left: round(day.target) - round(eaten.kcal),
      macros: {
        proteinG: round(macros.proteinG),
        carbsG: round(macros.carbsG),
        fatG: round(macros.fatG),
        ratio: { protein: round(macros.ratio.protein), carbs: round(macros.ratio.carbs), fat: round(macros.ratio.fat) },
      },
      nutrients: {
        fibreMinG: round(nutrients.fibreMinG),
        saltMaxG: round1(nutrients.saltMaxG),
        sugarMaxG: round(nutrients.sugarMaxG),
        saturatedFatMaxG: round(nutrients.saturatedFatMaxG),
      },
      week: { start, end, target: weekTarget, eaten: weekEaten, left: weekTarget - weekEaten, days: weekDays },
    })
  })
}
