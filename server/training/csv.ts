// The sets done as a CSV file (GET /api/export.csv, log.routes.ts).
import type { EntityManager } from '@mikro-orm/core'
import { csvField } from '../platform/csv.ts'
import { Exercise, MuscleGroup, SetDetail, SetLog } from './entities.ts'
import { groupsByExercise } from './exercises.ts'
import { detailOf } from './log.ts'
import { settingOn } from './setting.ts'
import type { SetDetail as Detail, Setting } from '../../shared/training/rules.ts'
import { bandsOf } from './bands.ts'
import { compareText } from '../platform/orm-types.ts'

/** One row per done set, for spreadsheets: by date, then exercise name. Its bands last, by name ("Red + Blue"). */
export async function setsCsv(em: EntityManager) {
  const bandNames = new Map((await bandsOf(em)).map((band) => [band.id, band.name])) // archived ones too
  const exercises = new Map((await em.find(Exercise, {})).map((e) => [e.id, e]))
  const groupNames = new Map((await em.find(MuscleGroup, {})).map((g) => [g.id, g.name]))
  const groupsOf = await groupsByExercise(em)
  const logs = (await em.find(SetLog, { setsDone: { $gt: 0 } }))
    .filter((log) => exercises.has(log.exerciseId))
    .map((log) => {
      const { name, easier, setting } = exercises.get(log.exerciseId)!
      return { date: log.date, exerciseId: log.exerciseId, name, easier, setting, setsDone: log.setsDone }
    })
    .sort((a, b) => compareText(a.date, b.date) || compareText(a.name, b.name))
  const details = new Map<string, Detail[]>()
  for (const row of await em.find(SetDetail, {}, { orderBy: { setNumber: 'asc' } })) {
    const key = JSON.stringify(row.setLog.slice(1)) // [date, exercise id]
    details.set(key, [...(details.get(key) ?? []), detailOf(row)])
  }
  const lines = [
    ['date', 'exercise', 'muscle groups', 'set', 'reps or seconds', 'kg', 'easier variation', 'its reps', 'setting', 'its value', 'reps in the time', 'bands'],
  ]
  for (const log of logs) {
    const groups = (groupsOf.get(log.exerciseId)?.groupIds ?? []).map((id) => groupNames.get(id)).join('; ')
    const logDetails = details.get(JSON.stringify([log.date, log.exerciseId])) ?? []
    const value = log.setting === null || log.setting === undefined ? undefined : (await settingOn(em, log.exerciseId, log.date))?.value
    const named = value === undefined ? '' : (JSON.parse(String(log.setting)) as Setting)
    const setting = named ? [named.unit ? `${named.name} (${named.unit})` : named.name, value] : ['', '']
    for (let set = 1; set <= Number(log.setsDone); set++) {
      const detail = logDetails.find((d) => d.setNumber === set)
      const easier = detail?.easierReps == null ? ['', ''] : [log.easier ?? '', detail.easierReps]
      const timed = detail?.timedReps ?? ''
      const bands = (detail?.bands ?? []).map((id) => bandNames.get(id)).join(' + ')
      lines.push([log.date, log.name, groups, set, detail?.reps ?? '', detail?.weightKg ?? '', ...easier, ...setting, timed, bands].map(String))
    }
  }
  return lines.map((fields) => fields.map(csvField).join(',')).join('\n') + '\n'
}
