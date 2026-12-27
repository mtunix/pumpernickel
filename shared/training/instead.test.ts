import { askedInstead, setsLeft } from './instead.ts'

test.each([
  ['4', 0, '4'],
  ['5–6', 0, '5–6'],
  ['4', 1, '3'],
  ['5–6', 2, '3–4'],
  ['5-6', 4, '1–2'],
  ['5–6', 5, ''],
  ['4', 6, ''],
  ['3 per leg', 0, '3 per leg'],
  ['3 per leg', 1, '2'],
])('of %s sets, %i done, there are "%s" left', (sets, done, left) => {
  expect(setsLeft(sets, done)).toBe(left)
})

const reps = { measure: 'reps', track: 'weighted' }
const seconds = { measure: 'seconds', track: 'amount' }
const session = { measure: 'reps', track: 'climbs' }
const planned = { sets: '4', reps: '8–12', optional: false, setsDone: 0 }
const nothing = { sets: '', reps: '', optional: false }

test.each([
  ['the sets and reps', planned, reps, reps, { sets: '4', reps: '8–12', optional: false }],
  ['only the sets when it counts seconds', planned, reps, seconds, { sets: '4', reps: '', optional: false }],
  ['the sets still to do', { ...planned, setsDone: 3 }, reps, reps, { sets: '1', reps: '8–12', optional: false }],
  ['that it is optional', { ...planned, optional: true }, reps, reps, { sets: '4', reps: '8–12', optional: true }],
  ['nothing of one whose sets are done', { ...planned, optional: true, setsDone: 4 }, reps, reps, nothing],
  ['nothing of sets, for a bouldering session', planned, reps, session, nothing],
  ['nothing of a bouldering session, for sets', { ...planned, sets: '1', reps: '' }, session, seconds, nothing],
  ['a session, for another session', { ...planned, sets: '1', reps: 'easy' }, session, session, { sets: '1', reps: 'easy', optional: false }],
])('an exercise swapped in takes over %s', (_what, planned, from, to, asked) => {
  expect(askedInstead(planned, from, to)).toEqual(asked)
})
