// The way so far on a skill's page: every session of its steps as one line, a row per step from the bottom up, and the
// same as a table. A point is as high in its row as the session came near the step's target (lineOf, skills/answers.ts).
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import type { LinePoint, SkillDetail } from '../../../shared/training/skills/answers.ts'
import { formatShortDayOrDate } from '../../common/dates.ts'
import { LineChart } from '../../common/LineChart.tsx'
import { useT } from '../../i18n/index.ts'
import { amountText, exerciseName } from './skill-text.ts'

export function SkillLine({ skill, today }: { skill: SkillDetail; today: string }) {
  const { skills: all, common } = useT()
  const t = all.line
  const { line, levels } = skill
  /** Its best set: "Tuck front lever, 12 s". */
  const session = ({ exercise, amount }: LinePoint) => `${exerciseName(exercise)}, ${amountText(amount, exercise)}`
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {line.length === 0 ? (
          <p className="text-muted-foreground">{t.none}</p>
        ) : (
          <>
            <LineChart
              label={t.chart}
              unit=""
              points={line}
              rows={{ names: Array.from({ length: levels }, (_, i) => (i + 1 === levels ? t.goal : `${i + 1}`)), textOf: (value) => t.near(percentOf(value)) }}
              notes={Object.fromEntries(line.map((point) => [point.date, session(point)]))}
            />
            <details className="text-sm">
              <summary className="-my-3 cursor-pointer py-3 text-muted-foreground">{t.summary}</summary>
              <table aria-label={t.table} className="mt-2 w-full">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="pb-1 font-normal">{common.date}</th>
                    <th className="pb-1 font-normal">{t.step}</th>
                    <th className="pr-3 pb-1 text-right font-normal">{t.bestSet}</th>
                    <th className="pb-1 text-right font-normal">{all.target}</th>
                  </tr>
                </thead>
                <tbody>
                  {line.toReversed().map((point) => (
                    <tr key={point.date} className="border-t align-baseline">
                      <td className="py-1.5 pr-3 whitespace-nowrap">{formatShortDayOrDate(point.date, today)}</td>
                      <td className="py-1.5 pr-3 hyphens-auto wrap-anywhere">{exerciseName(point.exercise)}</td>
                      <td className="py-1.5 pr-3 text-right whitespace-nowrap tabular-nums">{amountText(point.amount, point.exercise)}</td>
                      <td className="py-1.5 text-right whitespace-nowrap tabular-nums">{percentOf(point.value)} %</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  )
}

/** How near a session came to its step's target, in %. The line stops at 0.99, below the next step: that is all of it. */
function percentOf(value: number) {
  const share = value % 1
  return share > 0.985 ? 100 : Math.round(share * 100)
}
