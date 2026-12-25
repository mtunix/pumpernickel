// How the bones lie: what a pose leaves open must come out the way a body does it.
import { solve } from './skeleton.ts'
import { type V, add, lean } from './vec.ts'

test.each([
  [0, 'ahead', [1, 0, 0]],
  [60, 'ahead and up', [0.5, 0.87, 0]],
  [88, 'up', [0, 1, 0]],
  [110, 'back and up', [-0.34, 0.94, 0]],
])('the front of a straight leg that is raised by %i degrees faces %s', (raised, _, front) => {
  const way = add(lean(180 - raised), [0, 0, -0.045]) // (a little inwards, as in an L-sit)
  const k = solve({
    pel: [0, 1, 0],
    p: 0,
    head: 0,
    grip: 'flat',
    palm: (s) => [0, 0, -s],
    arm: () => [
      [0, -1, 0],
      [0, -1, 0],
    ],
    leg: () => [way, way],
    gear: () => [],
  })
  const facing = k.F.T1.X
  expect((front as V).reduce((sum, v, i) => sum + v * facing[i], 0)).toBeGreaterThan(0.98)
})
