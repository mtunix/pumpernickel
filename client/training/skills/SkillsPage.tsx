// More → Skills: the skills one can follow (front lever, …), those followed first, then all of them by group as a tree, a
// line each; and one of them (SkillPage.tsx). Which there are: shared/training/skills/skills.ts; how far one is, the
// server says.
import { ChevronRight, CircleCheck } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { SkillSummary } from '../../../shared/training/skills/answers.ts'
import { type SkillBranch, skillOf, treeOf } from '../../../shared/training/skills/graph.ts'
import { skillGroups } from '../../../shared/training/skills/skills.ts'
import { localToday } from '../../common/dates.ts'
import { NotLoaded } from '../../common/NotLoaded.tsx'
import { usePageData } from '../../common/page-data.ts'
import { useT } from '../../i18n/index.ts'
import { openSkill, useScrolledBack } from './open-skill.ts'
import { SkillPage } from './SkillPage.tsx'
import { SkillRow } from './SkillRow.tsx'
import { exerciseName, skillName } from './skill-text.ts'

/** skill: the one shown (the app keeps it in the URL); none: the list. */
export function SkillsPage({ skill, today = localToday() }: { skill?: string; today?: string }) {
  return skill ? <SkillPage key={skill} id={skill} today={today} /> : <SkillsList />
}

function SkillsList() {
  const t = useT().skills
  const { data, failed, reload } = usePageData<SkillSummary[]>('/api/skills')
  useScrolledBack(!!data)
  if (failed) return <NotLoaded what={t.notLoaded} onRetry={reload} />
  if (!data) return null
  const followed = data.filter(({ id, followed }) => followed && skillOf(id)) // (one of a newer server has no name here)
  return (
    <div className="flex flex-col gap-4">
      {followed.length === 0 && <p className="px-1 text-sm text-muted-foreground">{t.intro}</p>}
      {followed.length > 0 && (
        <Section title={t.followed}>
          <ul className="divide-y">
            {followed.map((skill) => (
              <Followed key={skill.id} skill={skill} />
            ))}
          </ul>
        </Section>
      )}
      {skillGroups
        .map((group) => ({ group, branches: treeOf(group) }))
        .filter(({ branches }) => branches.length)
        .map(({ group, branches }) => (
          <Section key={group} title={t.groups[group]}>
            <Branches branches={branches} summaries={data} />
          </Section>
        ))}
    </div>
  )
}

/** A list of skills in a card, as the pages under More. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-1.5">
      <h2 className="px-1 text-sm font-medium text-muted-foreground">{title}</h2>
      <Card className="gap-0 py-0">{children}</Card>
    </section>
  )
}

/** How many levels are set in, each by 20 px; deeper ones stand under the last, or a phone would have no room for names. */
const maxIndent = 3

/**
 * Skills of a group, each with those that build on it under it, joined by a line. One that is followed keeps its place:
 * without it, what builds on it would stand alone, and the tree would change its shape with every tap on Follow.
 */
function Branches({ branches, summaries, depth = 0 }: { branches: SkillBranch[]; summaries: SkillSummary[]; depth?: number }) {
  return (
    <ul className={cn(depth > 0 ? depth <= maxIndent && 'pl-5' : 'divide-y')}>
      {branches.map(({ skill, branches: under }, i) => (
        <li key={skill.id} className="relative">
          {depth > 0 && <Branch isLast={i === branches.length - 1} />}
          <SkillRow skill={skill} summary={summaries.find(({ id }) => id === skill.id)} />
          {under.length > 0 && <Branches branches={under} summaries={summaries} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  )
}

/** The line from the skill above, to the middle of a row and, unless it is the last one, on to the next. */
const Branch = ({ isLast }: { isLast: boolean }) => (
  <span aria-hidden className="text-muted-foreground/50">
    <span className={cn('absolute top-0 left-1 border-l border-current', isLast ? 'h-[22px] w-2 rounded-bl-sm border-b' : 'bottom-0')} />
    {!isLast && <span className="absolute top-[21px] left-[5px] w-[7px] border-t border-current" />}
  </span>
)

/** A skill one follows: the step one is on, and the way as segments. */
function Followed({ skill }: { skill: SkillSummary }) {
  const t = useT().skills
  return (
    <li>
      <button
        type="button"
        className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none focus-visible:bg-muted"
        onClick={() => openSkill(skill.id)}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium">{skillName(skill.id)}</span>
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
