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
  /**
   * Exercises about as hard as the goal, or harder, that neither its steps nor a family say so of (families.ts leaves out
   * what depends on the person): who trains one is past the steps before the goal, but has not reached it by that. Only
   * what nobody argues about: nothing whose difficulty hangs on a height, or on how much a band or the other hand helps.
   */
  alike?: StarterExerciseId[]
  /** From easy to hard; an exercise is a step of one skill at most (skills.test.ts). */
  steps: SkillStep[]
}

export const skills: Skill[] = [
  // Legs
  {
    id: 'pistol-squat',
    group: 'legs',
    goal: 'pistol-squat',
    needs: [
      { exercise: 'bodyweight-squat', target: { sets: 1, amount: 20 } },
      { exercise: 'bulgarian-split-squat', target: { sets: 3, amount: 8 } },
    ],
    alike: ['dragon-squat'],
    steps: [
      { exercise: 'assisted-pistol-squat', target: { sets: 3, amount: 5 } },
      { exercise: 'box-pistol', target: { sets: 3, amount: 5 } },
      { exercise: 'pistol-squat', target: { sets: 3, amount: 5 } },
    ],
  },
  {
    id: 'shrimp-squat',
    group: 'legs',
    goal: 'shrimp-squat',
    needs: [{ exercise: 'bulgarian-split-squat', target: { sets: 3, amount: 8 } }],
    alike: ['dragon-squat'],
    steps: [
      { exercise: 'beginner-shrimp-squat', target: { sets: 3, amount: 8 } },
      { exercise: 'intermediate-shrimp-squat', target: { sets: 3, amount: 8 } },
      { exercise: 'shrimp-squat', target: { sets: 3, amount: 8 } },
    ],
  },
  {
    id: 'dragon-squat',
    group: 'legs',
    goal: 'dragon-squat',
    needs: [
      { exercise: 'pistol-squat', target: { sets: 3, amount: 5 } },
      { exercise: 'shrimp-squat', target: { sets: 3, amount: 5 } },
    ],
    steps: [
      { exercise: 'assisted-dragon-squat', target: { sets: 3, amount: 5 } },
      { exercise: 'elevated-dragon-squat', target: { sets: 3, amount: 5 } },
      { exercise: 'dragon-squat', target: { sets: 3, amount: 3 } },
    ],
  },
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
  {
    id: 'bridge',
    group: 'legs',
    goal: 'bridge',
    needs: [{ exercise: 'glute-bridge', target: { sets: 3, amount: 12 } }],
    alike: ['stand-to-stand-bridge'],
    steps: [
      { exercise: 'straight-bridge', target: { sets: 3, amount: 12 } },
      { exercise: 'incline-bridge', target: { sets: 3, amount: 12 } },
      { exercise: 'bridge', target: { sets: 3, amount: 8 } },
    ],
  },
  {
    id: 'stand-to-stand-bridge',
    group: 'legs',
    goal: 'stand-to-stand-bridge',
    needs: [{ exercise: 'bridge', target: { sets: 3, amount: 8 } }],
    steps: [
      { exercise: 'wall-walk-bridge', target: { sets: 3, amount: 5 } },
      { exercise: 'stand-to-stand-bridge', target: { sets: 3, amount: 3 } },
    ],
  },
  // Push
  {
    id: 'push-up',
    group: 'push',
    goal: 'push-up',
    needs: [],
    alike: ['narrow-push-up', 'band-push-up', 'pseudo-planche-push-up', 'rto-push-up', 'handstand-push-up'],
    steps: [
      { exercise: 'wall-push-up', target: { sets: 3, amount: 8 } },
      { exercise: 'incline-push-up', target: { sets: 3, amount: 8 } },
      { exercise: 'knee-push-up', target: { sets: 3, amount: 8 }, after: ['wall-push-up'] },
      { exercise: 'push-up', target: { sets: 3, amount: 8 }, after: ['incline-push-up', 'knee-push-up'] },
    ],
  },
  {
    id: 'one-arm-push-up',
    group: 'push',
    goal: 'one-arm-push-up',
    needs: [{ exercise: 'push-up', target: { sets: 3, amount: 8 } }],
    steps: [
      { exercise: 'narrow-push-up', target: { sets: 3, amount: 8 } },
      { exercise: 'archer-push-up', target: { sets: 3, amount: 8 } },
      { exercise: 'incline-one-arm-push-up', target: { sets: 3, amount: 8 } },
      { exercise: 'one-arm-push-up', target: { sets: 3, amount: 5 } },
    ],
  },
  {
    id: 'rto-push-up',
    group: 'push',
    goal: 'rto-push-up',
    needs: [{ exercise: 'push-up', target: { sets: 3, amount: 8 } }],
    steps: [
      { exercise: 'ring-push-up', target: { sets: 3, amount: 8 } },
      { exercise: 'rto-push-up', target: { sets: 3, amount: 8 }, needs: [{ exercise: 'rto-support-hold', target: { sets: 3, amount: 15 } }] },
    ],
  },
  {
    // A skill of its own because the handstand push-up and the free handstand need it.
    id: 'wall-handstand',
    group: 'push',
    goal: 'chest-to-wall-handstand',
    needs: [],
    alike: ['handstand-toe-pull', 'freestanding-handstand', 'handstand-push-up'],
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
    alike: ['freestanding-handstand-push-up'],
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
    id: 'freestanding-handstand',
    group: 'push',
    goal: 'freestanding-handstand',
    needs: [{ exercise: 'chest-to-wall-handstand', target: { sets: 3, amount: 30 } }],
    alike: ['freestanding-handstand-push-up'],
    steps: [
      { exercise: 'handstand-kick-up', target: { sets: 1, amount: 5 } },
      { exercise: 'handstand-toe-pull', target: { sets: 3, amount: 5 } },
      { exercise: 'freestanding-handstand', target: { sets: 3, amount: 10 } },
    ],
  },
  {
    id: 'freestanding-handstand-push-up',
    group: 'push',
    goal: 'freestanding-handstand-push-up',
    needs: [
      { exercise: 'handstand-push-up', target: { sets: 3, amount: 5 } },
      { exercise: 'freestanding-handstand', target: { sets: 3, amount: 30 } },
    ],
    steps: [
      { exercise: 'deep-handstand-push-up', target: { sets: 3, amount: 5 } },
      { exercise: 'freestanding-handstand-push-up', target: { sets: 3, amount: 3 } },
    ],
  },
  {
    id: 'dip',
    group: 'push',
    goal: 'dip',
    needs: [],
    alike: ['straight-bar-dip'],
    steps: [
      { exercise: 'support-hold', target: { sets: 3, amount: 30 } },
      { exercise: 'negative-dip', target: { sets: 3, amount: 3, lowering: 7 } },
      { exercise: 'dip', target: { sets: 3, amount: 8 } },
    ],
  },
  {
    id: 'ring-dip',
    group: 'push',
    goal: 'ring-dip',
    needs: [{ exercise: 'dip', target: { sets: 3, amount: 8 } }],
    steps: [
      { exercise: 'ring-support-hold', target: { sets: 3, amount: 30 } },
      { exercise: 'rto-support-hold', target: { sets: 3, amount: 15 } },
      { exercise: 'ring-dip', target: { sets: 3, amount: 8 } },
    ],
  },
  {
    id: 'planche',
    group: 'push',
    goal: 'planche',
    straightArm: true,
    needs: [{ exercise: 'push-up', target: { sets: 1, amount: 20 } }],
    steps: [
      { exercise: 'planche-lean', target: { sets: 3, amount: 30 } },
      { exercise: 'frog-stand', target: { sets: 3, amount: 20 } },
      { exercise: 'tuck-planche', target: { sets: 3, amount: 15 }, needs: [{ exercise: 'pseudo-planche-push-up', target: { sets: 3, amount: 8 } }] },
      { exercise: 'advanced-tuck-planche', target: { sets: 3, amount: 10 } },
      { exercise: 'straddle-planche', target: { sets: 3, amount: 6 } },
      { exercise: 'planche', target: { sets: 1, amount: 5 } },
    ],
  },
  // Pull
  {
    id: 'pull-up',
    group: 'pull',
    goal: 'pull-up',
    needs: [],
    alike: ['chin-up', 'neutral-grip-pull-up', 'chest-to-bar-pull-up', 'false-grip-pull-up', 'archer-pull-up', 'negative-one-arm-pull-up'],
    steps: [
      { exercise: 'dead-hang', target: { sets: 3, amount: 30 } },
      { exercise: 'scapular-pull-up', target: { sets: 3, amount: 8 } },
      { exercise: 'negative-pull-up', target: { sets: 3, amount: 3, lowering: 7 } },
      { exercise: 'band-assisted-pull-up', target: { sets: 3, amount: 8 }, after: ['scapular-pull-up'] },
      { exercise: 'pull-up', target: { sets: 3, amount: 8 }, after: ['negative-pull-up', 'band-assisted-pull-up'] },
    ],
  },
  {
    id: 'one-arm-pull-up',
    group: 'pull',
    goal: 'one-arm-pull-up',
    needs: [{ exercise: 'pull-up', target: { sets: 1, amount: 12 } }],
    steps: [
      { exercise: 'archer-pull-up', target: { sets: 3, amount: 5 } },
      { exercise: 'assisted-one-arm-pull-up', target: { sets: 3, amount: 3 } },
      { exercise: 'negative-one-arm-pull-up', target: { sets: 3, amount: 3, lowering: 7 } },
      { exercise: 'one-arm-pull-up', target: { sets: 1, amount: 1 } },
    ],
  },
  {
    id: 'muscle-up',
    group: 'pull',
    goal: 'bar-muscle-up',
    needs: [
      { exercise: 'pull-up', target: { sets: 1, amount: 10 } },
      { exercise: 'dip', target: { sets: 1, amount: 10 } },
    ],
    steps: [
      { exercise: 'chest-to-bar-pull-up', target: { sets: 3, amount: 5 } },
      {
        exercise: 'negative-muscle-up',
        target: { sets: 3, amount: 3, lowering: 5 },
        needs: [{ exercise: 'straight-bar-dip', target: { sets: 3, amount: 5 } }],
      },
      { exercise: 'bar-muscle-up', target: { sets: 1, amount: 1 } },
    ],
  },
  {
    id: 'ring-muscle-up',
    group: 'pull',
    goal: 'ring-muscle-up',
    needs: [
      { exercise: 'pull-up', target: { sets: 1, amount: 10 } },
      { exercise: 'ring-dip', target: { sets: 3, amount: 8 } },
    ],
    steps: [
      { exercise: 'false-grip-pull-up', target: { sets: 3, amount: 5 } },
      { exercise: 'ring-muscle-up', target: { sets: 1, amount: 1 }, needs: [{ exercise: 'negative-muscle-up', target: { sets: 3, amount: 3, lowering: 5 } }] },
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
  {
    id: 'back-lever',
    group: 'pull',
    goal: 'back-lever',
    straightArm: true,
    needs: [{ exercise: 'pull-up', target: { sets: 1, amount: 5 } }],
    steps: [
      { exercise: 'german-hang', target: { sets: 3, amount: 30 } },
      { exercise: 'skin-the-cat', target: { sets: 3, amount: 3 } },
      { exercise: 'tuck-back-lever', target: { sets: 3, amount: 15 } },
      { exercise: 'advanced-tuck-back-lever', target: { sets: 3, amount: 10 } },
      { exercise: 'straddle-back-lever', target: { sets: 3, amount: 8 } },
      { exercise: 'back-lever', target: { sets: 1, amount: 5 } },
    ],
  },
  {
    id: 'one-arm-row',
    group: 'pull',
    goal: 'one-arm-row',
    needs: [],
    steps: [
      { exercise: 'inverted-row', target: { sets: 3, amount: 8 } },
      { exercise: 'elevated-row', target: { sets: 3, amount: 8 } },
      { exercise: 'archer-row', target: { sets: 3, amount: 8 } },
      { exercise: 'one-arm-row', target: { sets: 3, amount: 5 } },
    ],
  },
  // Core
  {
    id: 'l-sit',
    group: 'core',
    goal: 'l-sit',
    needs: [{ exercise: 'support-hold', target: { sets: 3, amount: 15 } }],
    alike: ['straddle-l-sit', 'v-sit'],
    steps: [
      { exercise: 'foot-supported-l-sit', target: { sets: 3, amount: 20 } },
      { exercise: 'tuck-l-sit', target: { sets: 3, amount: 20 } },
      { exercise: 'one-leg-l-sit', target: { sets: 3, amount: 10 } },
      { exercise: 'l-sit', target: { sets: 3, amount: 15 } },
    ],
  },
  {
    id: 'v-sit',
    group: 'core',
    goal: 'v-sit',
    needs: [{ exercise: 'l-sit', target: { sets: 3, amount: 15 } }],
    steps: [
      { exercise: 'straddle-l-sit', target: { sets: 3, amount: 10 } },
      { exercise: 'v-sit', target: { sets: 3, amount: 5 } },
    ],
  },
  {
    id: 'toes-to-bar',
    group: 'core',
    goal: 'toes-to-bar',
    needs: [],
    steps: [
      { exercise: 'reverse-crunch', target: { sets: 3, amount: 8 } },
      { exercise: 'lying-leg-raise', target: { sets: 3, amount: 8 } },
      { exercise: 'hanging-knee-raise', target: { sets: 3, amount: 8 } },
      { exercise: 'hanging-leg-raise', target: { sets: 3, amount: 8 } },
      { exercise: 'toes-to-bar', target: { sets: 3, amount: 8 } },
    ],
  },
  {
    id: 'dragon-flag',
    group: 'core',
    goal: 'dragon-flag',
    needs: [{ exercise: 'lying-leg-raise', target: { sets: 1, amount: 15 } }],
    steps: [
      { exercise: 'tuck-dragon-flag', target: { sets: 3, amount: 8 } },
      { exercise: 'one-leg-dragon-flag', target: { sets: 3, amount: 5 } },
      { exercise: 'negative-dragon-flag', target: { sets: 3, amount: 5, lowering: 5 } },
      { exercise: 'dragon-flag', target: { sets: 3, amount: 5 } },
    ],
  },
  {
    id: 'standing-ab-wheel-rollout',
    group: 'core',
    goal: 'standing-ab-wheel-rollout',
    needs: [
      { exercise: 'plank', target: { sets: 3, amount: 30 } },
      { exercise: 'hollow-hold', target: { sets: 3, amount: 30 } },
    ],
    steps: [
      { exercise: 'ab-wheel-rollout', target: { sets: 3, amount: 8 } },
      { exercise: 'standing-ab-wheel-rollout', target: { sets: 3, amount: 5 } },
    ],
  },
  {
    id: 'human-flag',
    group: 'core',
    goal: 'human-flag',
    straightArm: true,
    needs: [
      { exercise: 'pull-up', target: { sets: 1, amount: 8 } },
      { exercise: 'pike-push-up', target: { sets: 1, amount: 10 } },
    ],
    steps: [
      { exercise: 'vertical-flag', target: { sets: 3, amount: 20 } },
      { exercise: 'tuck-flag', target: { sets: 3, amount: 10 } },
      { exercise: 'one-leg-flag', target: { sets: 3, amount: 8 } },
      { exercise: 'straddle-flag', target: { sets: 3, amount: 6 } },
      { exercise: 'human-flag', target: { sets: 1, amount: 5 } },
    ],
  },
]
