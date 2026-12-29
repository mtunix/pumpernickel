// The skills that build on one, on its page (SkillPage.tsx): a quiet list, and once its goal is reached what to go on to.
import { Trophy } from 'lucide-react'
import { Card, CardHeader } from '@/components/ui/card'
import type { SkillDetail, SkillSummary } from '../../../shared/training/skills/answers.ts'
import { opens, skillOf } from '../../../shared/training/skills/graph.ts'
import { useT } from '../../i18n/index.ts'
import { SkillRow } from './SkillRow.tsx'

/** place: where on the page it is asked for. Reached, with one of them not yet, it is on top, else at the end. */
export function SkillNext({ skill, all, place }: { skill: SkillDetail; all?: SkillSummary[]; place: 'top' | 'end' }) {
  const t = useT().skills
  const next = opens(skillOf(skill.id)!)
  const summaryOf = (id: string) => all?.find((summary) => summary.id === id)
  const isDue = skill.done && next.some(({ id }) => !summaryOf(id)?.done)
  if (!next.length || (place === 'top') !== isDue) return null
  return (
    <section aria-labelledby="skill-next" className="rounded-xl bg-card">
      <Card className={isDue ? 'gap-1 bg-success/10 pb-1 ring-success/40' : 'gap-1 pb-1'}>
        <CardHeader>
          {isDue ? (
            <h2 id="skill-next" className="flex items-center gap-2 font-heading text-base font-semibold text-success">
              <Trophy className="size-4 shrink-0" aria-hidden /> {t.goalReachedNext}
            </h2>
          ) : (
            <h2 id="skill-next" className="font-heading text-base font-semibold">
              {t.buildsOnThis}
            </h2>
          )}
        </CardHeader>
        <ul>
          {next.map((one) => (
            <li key={one.id}>
              <SkillRow skill={one} summary={summaryOf(one.id)} />
            </li>
          ))}
        </ul>
      </Card>
    </section>
  )
}
