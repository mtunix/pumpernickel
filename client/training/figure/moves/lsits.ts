// L-sits, from the heels still on the floor to the V: the hips held off the ground on straight arms, the shoulders pressed down.
import { wristUp } from '../stance.ts'
import type { Move, Pose, Side } from '../types.ts'
import { type V, add, cos, lean, sin } from '../vec.ts'
import { blocks } from './core.ts'

/** How far beside the middle the hands are; on two sturdy blocks the hips and legs are seen to float. */
const apart = 0.235
const onBlocks = { 'hand L': 'left block', 'hand R': 'right block' } as const

/** On flat hands beside the hips, the elbows locked and the shoulders pressed down; an L-sit is what the trunk and the legs do. */
function sit(t: number, top: number, body: Pick<Pose, 'pel' | 'p' | 'bend' | 'head' | 'leg' | 'flex'> & Partial<Pose>): Pose {
  return {
    drop: 0.03,
    breath: t,
    grip: 'flat',
    palm: () => [0, -1, 0],
    point: (s) => [1, 0, s * 0.15],
    hand: (s) => [0.02, top + wristUp, s * apart],
    elbow: (s) => [-1, 0, s * 0.4],
    gear: () => blocks(top, apart),
    ...body,
  }
}
/** A straight leg along `degrees` (90: level, less: raised), the feet together. */
const straight = (s: Side, degrees: number): [V, V] => {
  const along = add(lean(degrees), [0, 0, -s * 0.045])
  return [along, along]
}

export const lsits: Record<string, Move> = {
  'foot-supported-l-sit': {
    kind: 'hold',
    yaw: 32,
    main: ['abs'],
    help: [],
    touch: { ...onBlocks, 'heel L': 'floor', 'heel R': 'floor' },
    pose: (t) => sit(t, 0.12, { pel: [-0.09, 0.228, 0], p: 4, bend: 4, head: 4, leg: (s) => straight(s, 99.2), flex: 8 }),
  },
  'one-leg-l-sit': {
    kind: 'hold',
    yaw: 32,
    one: 1,
    main: ['abs'],
    help: [],
    touch: onBlocks,
    pose: (t) =>
      sit(t, 0.2, {
        pel: [-0.075, 0.311, 0],
        p: -1,
        bend: 12,
        head: 6,
        leg: (s) => (s > 0 ? straight(s, 88) : [add(lean(44), [0, 0, 0.04]), add(lean(192), [0, 0, 0.03])]),
        flex: (s) => (s > 0 ? 45 : 20),
      }),
  },
  'straddle-l-sit': {
    kind: 'hold',
    yaw: 48,
    pitch: 18, // from higher up, for how far apart the legs are
    main: ['abs'],
    help: [],
    touch: { 'hand L': 'floor', 'hand R': 'floor' },
    pose(t) {
      const out = (s: Side): V => [cos(50), 0.05, s * sin(50)]
      return sit(t, 0, {
        pel: [-0.129, 0.159, 0],
        p: 9,
        bend: 20,
        head: 18,
        drop: 0.045,
        blade: 8,
        hand: (s) => [0.02, wristUp, s * 0.08],
        elbow: () => [-1, 0, 0],
        leg: (s) => [out(s), out(s)],
        flex: 45,
        gear: () => [],
      })
    },
  },
  'v-sit': {
    kind: 'hold',
    yaw: 24,
    main: ['abs'],
    help: [],
    touch: onBlocks,
    pose: (t) => sit(t, 0.2, { pel: [0.06, 0.329, 0], p: -34, bend: 14, head: -8, leg: (s) => straight(s, 38), flex: 45 }),
  },
}
