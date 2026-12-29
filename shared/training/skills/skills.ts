// The skills one can follow (pull-up, front lever, handstand push-up): each a goal one could be happy to stop at and the
// steps on the way to it, every step an exercise of the library with the target that says it is time for the next. A
// harder goal is a skill of its own that needs this one's, never more steps after it: so the skills make a tree
// (graph.ts). Plain data, read with graph.ts; what counts as reaching a target is in docs/reference/how-it-counts.md,
// "Skills". The targets are coaching conventions, no measured values.
import type { StarterExerciseId } from '../starter/exercises.ts'

/**
 * Sets of so many reps or seconds, as the library exercise counts them (for one side where it does). lowering: the
 * seconds down each rep takes, only shown.
 */
export type Target = { sets: number; amount: number; lowering?: number }

/** What usually comes first. It blocks nothing: it is only shown as met or open. One that is a skill's goal makes this skill build on that one. */
export type Need = { exercise: StarterExerciseId; target: Target }

/** after: the steps it comes after, of which one is enough; left out: the step above it. */
export type SkillStep = { exercise: StarterExerciseId; target: Target; after?: StarterExerciseId[]; needs?: Need[] }

/** Where a skill stands on More → Skills, in this order. */
export const skillGroups = ['legs', 'push', 'pull', 'core'] as const
export type SkillGroup = (typeof skillGroups)[number]

export type Skill = {
  /** Permanent: the skills a person follows are kept by it, so it is never renamed nor used again. */
  id: string
  group: SkillGroup
  /** The last step. */
  goal: StarterExerciseId
  /** Held with straight arms, hard on elbows and shoulders: following it shows a caution. */
  straightArm?: true
  needs: Need[]
  /** From easy to hard; an exercise is a step of one skill at most (skills.test.ts). */
  steps: SkillStep[]
}

export const skills: Skill[] = [
  // Legs
  {
    id: 'nordic-curl',
    group: 'legs',
    goal: 'nordic-curl',
    needs: [{ exercise: 'single-leg-glute-bridge', target: { sets: 3, amount: 8 } }],
    steps: [
      { exercise: 'sliding-leg-curl', target: { sets: 3, amount: 8 } },
      { exercise: 'single-leg-sliding-leg-curl', target: { sets: 3, amount: 8 } },
      { exercise: 'negative-nordic-curl', target: { sets: 3, amount: 5 } },
      { exercise: 'nordic-curl', target: { sets: 3, amount: 5 } },
    ],
  },
  // Push
  {
    // A skill of its own because the handstand push-up needs it.
    id: 'wall-handstand',
    group: 'push',
    goal: 'chest-to-wall-handstand',
    needs: [],
    steps: [
      { exercise: 'wall-walk', target: { sets: 3, amount: 5 } },
      { exercise: 'chest-to-wall-handstand', target: { sets: 3, amount: 30 } },
    ],
  },
  {
    id: 'handstand-push-up',
    group: 'push',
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
  // Pull
  {
    id: 'pull-up',
    group: 'pull',
    goal: 'pull-up',
    needs: [],
    steps: [
      { exercise: 'dead-hang', target: { sets: 3, amount: 30 } },
      { exercise: 'scapular-pull-up', target: { sets: 3, amount: 8 } },
      { exercise: 'negative-pull-up', target: { sets: 3, amount: 3, lowering: 7 } },
      { exercise: 'band-assisted-pull-up', target: { sets: 3, amount: 8 }, after: ['scapular-pull-up'] },
      { exercise: 'pull-up', target: { sets: 3, amount: 8 }, after: ['negative-pull-up', 'band-assisted-pull-up'] },
    ],
  },
  {
    id: 'front-lever',
    group: 'pull',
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
]
