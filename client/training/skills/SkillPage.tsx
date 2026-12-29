// One skill on More → Skills: what it is, following it, the way to it (SkillPath.tsx) and what builds on it (SkillNext.tsx).
import { useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import type { SkillDetail, SkillSummary, StepAnswer } from '../../../shared/training/skills/answers.ts'
import { skillOf } from '../../../shared/training/skills/graph.ts'
import { api } from '../../common/api.ts'
import { ConfirmDialog } from '../../common/ConfirmDialog.tsx'
import { ErrorLine } from '../../common/ErrorLine.tsx'
import { useFocusWhenLost } from '../../common/focus.ts'
import { NotLoaded } from '../../common/NotLoaded.tsx'
import { usePageData } from '../../common/page-data.ts'
import { useBusy } from '../../common/use-busy.ts'
import { useT } from '../../i18n/index.ts'
import { useStatus } from '../../offline/status.ts'
import { ExerciseInfo } from '../exercises/ExerciseInfo.tsx'
import type { Exercise } from '../types.ts'
import { useScrolledBack } from './open-skill.ts'
import { SkillLine } from './SkillLine.tsx'
import { SkillNext } from './SkillNext.tsx'
import { SkillPath } from './SkillPath.tsx'
import { skillName } from './skill-text.ts'
import { type StepMove, StepSheet } from './StepSheet.tsx'

const noExercises: Exercise[] = []

export function SkillPage({ id, today }: { id: string; today: string }) {
  const { skills: t, offline } = useT()
  const { data: skill, failed, error, save, reload } = usePageData<SkillDetail>(`/api/skills/${id}`)
  const { data: all } = usePageData<SkillSummary[]>('/api/skills') // how far one is in those that build on it
  const exercisesRead = usePageData<Exercise[]>('/api/exercises')
  const exercises = exercisesRead.data ?? noExercises
  const [move, setMove] = useState<StepMove>()
  const [info, setInfo] = useState<{ libraryId: string; open: boolean }>()
  const page = useRef<HTMLDivElement>(null)
  const whenFocusLost = useFocusWhenLost()
  useScrolledBack(!!skill)
  if (failed) return <NotLoaded what={t.notLoaded} onRetry={reload} />
  if (!skill) return null

  /** Changes neither the plan nor what is logged. The button tapped goes with it, so the focus goes to the other one. */
  function follow(followed: boolean) {
    whenFocusLost(() => page.current?.querySelector<HTMLElement>('[data-follow]'))
    return save(followed ? api.put(`/api/skills/${id}/followed`, {}) : api.delete(`/api/skills/${id}/followed`))
  }

  /**
   * A tap on a step: how it is done, or the sheet that puts it into the plan, once the skill is followed and for one not
   * planned yet. It takes the place of the planned step one is on, if any.
   */
  function open({ exercise, planned }: StepAnswer) {
    if (!skill!.followed || planned.length) return setInfo({ libraryId: exercise, open: true })
    const from = skill!.steps.find((step) => step.exercise === skill!.step && step.planned.length)
    setMove({ skill: id, to: [exercise], from: from?.exercise })
  }

  // Without a session yet: said what will be there, unless the step one is on logs nothing a point could show.
  const willHaveLine = skill.followed && skill.steps.some((step) => step.exercise === skill.step && step.tracked)
  const yours = exercises.find((exercise) => exercise.id === skill.steps.find((step) => step.exercise === info?.libraryId)?.exerciseId)
  return (
    <div ref={page} className="flex flex-col gap-4">
      {/* (without a connection the button says so itself, for as long as that lasts) */}
      <ErrorLine error={error === offline.errors.needsConnection ? '' : error} />
      <Card>
        <CardHeader>
          <h2 className="font-heading text-lg leading-snug font-semibold">{skillName(id)}</h2>
          <CardDescription>{t.about[id]}</CardDescription>
        </CardHeader>
        <CardContent>
          <Follow key={String(skill.followed)} id={id} followed={skill.followed} onFollow={follow} />
        </CardContent>
      </Card>
      <SkillNext skill={skill} all={all} place="top" />
      <SkillPath
        skill={skill}
        exercises={exercises}
        onInfo={(libraryId) => setInfo({ libraryId, open: true })}
        onOpen={open}
        onMove={skill.followed ? (to, from) => setMove({ skill: id, to, from }) : undefined}
      />
      {(skill.line.length > 0 || willHaveLine) && <SkillLine skill={skill} today={today} />}
      <SkillNext skill={skill} all={all} place="end" />
      <StepSheet
        move={move}
        today={today}
        onMoved={reload}
        onRefused={reload}
        onClose={() => setMove(undefined)}
        focusAfter={() => page.current?.querySelector<HTMLElement>('[aria-current="step"] button')?.focus()}
      />
      {info && (
        <ExerciseInfo
          key={info.libraryId}
          libraryId={info.libraryId}
          name={yours?.name}
          have={exercises}
          onAdded={() => {
            exercisesRead.reload()
            reload()
          }}
          open={info.open}
          onOpenChange={(open) => setInfo({ ...info, open })}
        />
      )}
    </div>
  )
}

/** Follow, or that one does and the way out. Following one held with straight arms shows the caution first. It needs a connection. */
function Follow({ id, followed, onFollow }: { id: string; followed: boolean; onFollow: (followed: boolean) => Promise<boolean> }) {
  const { skills: t, offline } = useT()
  const { online } = useStatus()
  const [busy, run] = useBusy()
  const straightArm = skillOf(id)?.straightArm
  const change = (to: boolean) => void run(() => onFollow(to))
  const needsConnection = !online && <p className="text-sm text-muted-foreground">{offline.errors.needsConnection}</p>

  if (followed)
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <p className="flex flex-1 items-center gap-1.5 text-sm">
            <Check className="size-4 shrink-0 text-success" aria-hidden /> {t.follow.following}
          </p>
          <Button data-follow variant="outline" className="h-11 text-muted-foreground" disabled={busy || !online} onClick={() => change(false)}>
            {t.follow.unfollow}
          </Button>
        </div>
        {needsConnection}
      </div>
    )
  const button = (
    <Button data-follow className="h-11" disabled={busy || !online} onClick={straightArm ? undefined : () => change(true)}>
      {t.follow.follow}
    </Button>
  )
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-sm">{t.follow.text}</p>
      {straightArm ? (
        <ConfirmDialog title={t.caution.title} text={t.caution.text} confirm={t.follow.follow} onConfirm={() => change(true)}>
          {button}
        </ConfirmDialog>
      ) : (
        button
      )}
      {needsConnection}
    </div>
  )
}
