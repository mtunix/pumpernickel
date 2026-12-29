// Push-ups on low rings: the palms facing each other all through, or the rings turned out at the top.
import type { Move, Pose } from '../types.ts'
import { mix } from '../vec.ts'
import { onRings, plank } from './supports.ts'

/** At t, lowered by `down` (0…1): on rings `ahead` of the toes, turned out by so many degrees. */
const pushUp = (t: number, down: number, ahead: number, out: number): Pose => ({
  ...plank(mix(64.75, 86.6, down), mix(78, 66, down)),
  ...onRings(
    out,
    // just clear of the floor
    (s) => [ahead, 0.1, s * mix(0.28, 0.262, t)],
    (s) => [ahead - 0.05, 2.5, s * 0.52],
  ),
  blade: mix(3, -12, down),
  // the elbows go back beside the ribs, inside the straps
  elbow: (s) => [-1, 0.3, s * 0.05],
})

const onRingsAndBalls = {
  kind: 'rep',
  yaw: 62,
  pitch: 9,
  main: ['chest'],
  help: ['triceps', 'Deltoid, front'],
  held: 'the rings on their straps',
  touch: { 'hand L': 'rings', 'hand R': 'rings', 'ball L': 'floor', 'ball R': 'floor', 'toes L': 'floor', 'toes R': 'floor' },
} satisfies Partial<Move>

export const ringPushups: Record<string, Move> = {
  'ring-push-up': { ...onRingsAndBalls, pose: (t) => pushUp(t, t, 1.21, 0) },
  // The arms bend only as the rings turn back in, or the straps would go through them; on the way up the turn comes last.
  'rto-push-up': { ...onRingsAndBalls, pose: (t) => pushUp(t, t ** 1.8, 1.17, 80 * (1 - t) ** 3.3) },
}
