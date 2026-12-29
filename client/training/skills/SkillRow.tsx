// A skill as one line that opens its page: its name and how far one is. In the list by group (SkillsPage.tsx) and among
// those that build on another (SkillNext.tsx).
import { Bookmark, ChevronRight, CircleCheck } from 'lucide-react'
import type { SkillSummary } from '../../../shared/training/skills/answers.ts'
import { levelsOf } from '../../../shared/training/skills/graph.ts'
import type { Skill } from '../../../shared/training/skills/skills.ts'
import { useT } from '../../i18n/index.ts'
import { openSkill } from './open-skill.ts'
import { skillName } from './skill-text.ts'

/** summary: how far one is; undefined: not known (yet), then only how many steps there are. */
export function SkillRow({ skill, summary }: { skill: Skill; summary?: SkillSummary }) {
  const t = useT().skills
  return (
    <button
      type="button"
      className="flex min-h-11 w-full items-center gap-2 px-4 py-1 text-left leading-tight outline-none hover:bg-muted focus-visible:bg-muted"
      onClick={() => openSkill(skill.id)}
    >
      {/* The mark beside the name, not in its text: there it would stand alone on a second line where the name just fits. */}
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="min-w-0 hyphens-auto wrap-break-word">{skillName(skill.id)}</span>{' '}
        {summary?.followed && (
          <>
            <Bookmark className="size-3.5 shrink-0 fill-primary text-primary" aria-hidden />
            <span className="sr-only">{t.youFollow}</span>
          </>
        )}
      </span>{' '}
      <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
        {summary?.done ? (
          <>
            <CircleCheck className="size-4 text-success" aria-hidden />
            <span className="sr-only">{t.goalReached}</span>
          </>
        ) : summary && (summary.followed || summary.level > 1) ? (
          t.stepOf(summary.level, summary.levels)
        ) : (
          t.steps(levelsOf(skill))
        )}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  )
}
