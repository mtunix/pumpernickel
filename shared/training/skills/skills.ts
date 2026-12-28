// The skills one can follow (front lever, handstand push-up, wall handstand): each a goal and the steps on the way to it,
// every step an exercise of the library with the target that says it is time for the next. Plain data, read with graph.ts;
// what counts as reaching a target is in docs/reference/how-it-counts.md, "Skills". The targets are coaching conventions,
// no measured values.
import type { StarterExerciseId } from '../starter/exercises.ts'

/**
 * Sets of so many reps or seconds, as the library exercise counts them (for one side where it does). lowering: the
 * seconds down each rep takes, only shown.
 */
export type Target = { sets: number; amount: number; lowering?: number }

/** What usually comes first. It blocks nothing: it is only shown as met or open. */
export type Need = { exercise: StarterExerciseId; target: Target }

/** after: the steps it comes after, of which one is enough; left out: the step above it. */
export type SkillStep = { exercise: StarterExerciseId; target: Target; after?: StarterExerciseId[]; needs?: Need[] }

export type Skill = {
  /** Permanent: the skills a person follows are kept by it, so it is never renamed nor used again. */
  id: string
  /** The last step. */
  goal: StarterExerciseId
  /** Held with straight arms, hard on elbows and shoulders: following it shows a caution. */
  straightArm?: true
  needs: Need[]
  /** From easy to hard; an exercise is a step of one skill at most (skills.test.ts). */
  steps: SkillStep[]
}

export const skills: Skill[] = [
  {
    id: 'front-lever',
    goal: 'front-lever',
    straightArm: true,
    needs: [
      { exercise: 'pull-up', target: { sets: 1, amount: 8 } },
      { exercise: 'inverted-row', target: { sets: 3, amount: 8 } },
      { exercise: 'hollow-hold', target: { sets: 3, amount: 30 } },
    ],
    steps: [
      { exercise: 'tuck-front-lever', target: { sets: 3, amount: 15 } },
      { exercise: 'advanced-tuck-front-lever', target: { sets: 3, amount: 12 } },
      { exercise: 'one-leg-front-lever', target: { sets: 3, amount: 10 } },
      { exercise: 'straddle-front-lever', target: { sets: 3, amount: 10 }, after: ['advanced-tuck-front-lever'] },
      { exercise: 'front-lever', target: { sets: 1, amount: 5 }, after: ['one-leg-front-lever', 'straddle-front-lever'] },
    ],
  },
  {
    id: 'handstand-push-up',
    goal: 'handstand-push-up',
    needs: [{ exercise: 'push-up', target: { sets: 3, amount: 8 } }],
    steps: [
      { exercise: 'pike-push-up', target: { sets: 3, amount: 8 } },
      { exercise: 'elevated-pike-push-up', target: { sets: 3, amount: 8 } },
      {
        exercise: 'negative-handstand-push-up',
        target: { sets: 3, amount: 3, lowering: 5 },
        needs: [{ exercise: 'chest-to-wall-handstand', target: { sets: 3, amount: 30 } }],
      },
      { exercise: 'handstand-push-up', target: { sets: 3, amount: 5 } },
    ],
  },
  {
    // A skill of its own because the handstand push-up needs it.
    id: 'wall-handstand',
    goal: 'chest-to-wall-handstand',
    needs: [],
    steps: [
      { exercise: 'wall-walk', target: { sets: 3, amount: 5 } },
      { exercise: 'chest-to-wall-handstand', target: { sets: 3, amount: 30 } },
    ],
  },
]
