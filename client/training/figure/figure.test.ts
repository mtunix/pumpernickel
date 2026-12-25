// Which muscles an exercise lights up on the figure.
import { figureOf } from './figure.ts'
import { muscles } from './muscles.ts'
import type { Move } from './types.ts'
import { plant } from './stance.ts'

const standing: Move = {
  kind: 'hold',
  yaw: 90,
  main: ['obliques', 'forearms'],
  help: [],
  touch: {},
  pose: () => ({
    pel: [0, 0.927, 0],
    p: 0,
    head: 0,
    grip: 'flat',
    palm: (s) => [0, 0, -s],
    arm: () => [
      [0, -1, 0],
      [0, -1, 0],
    ],
    foot: (s) => plant(s, [0, 0, s * 0.1]),
    gear: () => [],
  }),
}
/** The sides on which a muscle of this group is lit. */
function lit(move: Move, group: string) {
  const { lamp, info } = figureOf(move)
  const found = new Set<string>()
  for (const [i, level] of lamp.entries()) {
    const id = info[i * 8 + 2]
    if (level && muscles[(id - 1) >> 1].g === group) found.add(id % 2 ? 'left' : 'right')
  }
  return [...found].sort()
}

test('a weight in one hand works that forearm and the other flank', () => {
  expect(lit(standing, 'obliques')).toEqual(['left', 'right'])
  const carry: Move = { ...standing, one: 1, flank: -1 }
  expect(lit(carry, 'forearms')).toEqual(['right'])
  expect(lit(carry, 'obliques')).toEqual(['left'])
})
