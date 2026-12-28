// More → Skills: the skills one can follow (front lever, …), those followed first, and one of them (SkillPage.tsx).
// Which there are: shared/training/skills/skills.ts; how far one is, the server says.
import { ChevronRight, CircleCheck } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { SkillSummary } from '../../../shared/training/skills/answers.ts'
import { skillOf } from '../../../shared/training/skills/graph.ts'
import { localToday } from '../../common/dates.ts'
import { NotLoaded } from '../../common/NotLoaded.tsx'
import { usePageData } from '../../common/page-data.ts'
import { useT } from '../../i18n/index.ts'
import { openSkill } from './open-skill.ts'
import { SkillPage } from './SkillPage.tsx'
import { exerciseName, skillName } from './skill-text.ts'

/** skill: the one shown (the app keeps it in the URL); none: the list. */
export function SkillsPage({ skill, today = localToday() }: { skill?: string; today?: string }) {
  return skill ? <SkillPage key={skill} id={skill} today={today} /> : <SkillsList />
}

function SkillsList() {
  const t = useT().skills
  const { data, failed, reload } = usePageData<SkillSummary[]>('/api/skills')
  if (failed) return <NotLoaded what={t.notLoaded} onRetry={reload} />
  if (!data) return null
  const skills = data.filter(({ id }) => skillOf(id)) // (one of a newer server has no name here)
  const followed = skills.filter((skill) => skill.followed)
  const others = skills.filter((skill) => !skill.followed)
  return (
    <div className="flex flex-col gap-4">
      {followed.length === 0 && <p className="px-1 text-sm text-muted-foreground">{t.intro}</p>}
      {followed.length > 0 && (
        <Group title={t.followed}>
          {followed.map((skill) => (
            <SkillRow key={skill.id} id={skill.id}>
              <span className="text-sm text-muted-foreground">
                {skill.done ? (
                  <span className="flex items-center gap-1 font-medium text-success">
                    <CircleCheck className="size-4 shrink-0" aria-hidden /> {t.goalReached}
                  </span>
                ) : (
                  `${t.stepOf(skill.level, skill.levels)} · ${exerciseName(skill.step)}`
                )}
              </span>
              <Levels {...skill} />
            </SkillRow>
          ))}
        </Group>
      )}
      {others.length > 0 && (
        <Group title={followed.length ? t.others : undefined}>
          {others.map(({ id, levels }) => (
            <SkillRow key={id} id={id}>
              <span className="text-sm text-muted-foreground">{t.about[id]}</span>
              <span className="text-xs text-muted-foreground">{t.steps(levels)}</span>
            </SkillRow>
          ))}
        </Group>
      )}
    </div>
  )
}

/** A list of skills in a card, as the pages under More. */
function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-1.5">
      {title && <h2 className="px-1 text-sm font-medium text-muted-foreground">{title}</h2>}
      <Card className="gap-0 py-0">
        <ul className="divide-y">{children}</ul>
      </Card>
    </section>
  )
}

function SkillRow({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <li>
      <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none focus-visible:bg-muted" onClick={() => openSkill(id)}>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium">{skillName(id)}</span>
          {children}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </li>
  )
}

/**
 * The way as segments, those behind filled, the one in hand in the accent and thicker (in Rye Field the accent is a green
 * like that of the others); the line above says it in words.
 */
function Levels({ level, levels, done }: SkillSummary) {
  return (
    <span className="mt-1 flex h-2.5 items-center gap-1" aria-hidden>
      {Array.from({ length: levels }, (_, i) => i + 1).map((n) => (
        <span key={n} className={cn('flex-1 rounded-full', done || n < level ? 'h-1.5 bg-success' : n === level ? 'h-2.5 bg-primary' : 'h-1.5 bg-border')} />
      ))}
    </span>
  )
}
