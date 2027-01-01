// The diary as CSV, one row per entry, for spreadsheets (GET /api/export-diary.csv in diary.routes.ts).
import type { EntityManager } from '@mikro-orm/core'
import type { MealKey } from '../../shared/diary/meals.ts'
import { nutrientKeys } from '../../shared/food-data/item.ts'
import { csvField } from '../platform/csv.ts'
import { plainRows } from '../platform/orm-types.ts'
import { toEntries } from './diary.ts'
import { DiaryEntry } from './entities.ts'
import { meals } from './meals.ts'

/** Every entry by date, meal (in the day's order) and place in it, under a header row. */
export async function diaryCsv(em: EntityManager) {
  const names = new Map((await meals(em)).map((meal) => [meal.key, meal.name]))
  const rows = await plainRows(em, DiaryEntry, {}, { orderBy: { date: 'asc', meal: 'asc', sort: 'asc', id: 'asc' } })
  const order = [...names.keys()]
  rows.sort((a, b) => String(a.date).localeCompare(String(b.date)) || order.indexOf(a.meal as MealKey) - order.indexOf(b.meal as MealKey))
  const lines = [
    [
      'date',
      'meal',
      'food',
      'brand',
      'amount',
      'unit',
      'portion',
      'portions',
      'kcal',
      'protein g',
      'carbs g',
      'sugar g',
      'fat g',
      'saturated fat g',
      'fibre g',
      'salt g',
    ],
  ]
  for (const entry of await toEntries(em, rows)) {
    lines.push(
      [
        entry.date,
        names.get(entry.meal) ?? entry.meal,
        entry.name,
        entry.brand ?? '',
        entry.amount ?? '',
        entry.unit ?? '',
        entry.portionName ?? '',
        entry.portionCount ?? '',
        ...nutrientKeys.map((key) => entry.nutrients[key] ?? ''),
      ].map(String),
    )
  }
  return lines.map((fields) => fields.map(csvField).join(',')).join('\n') + '\n'
}
