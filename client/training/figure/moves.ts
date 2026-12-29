// The movement of every library exercise, by its id (shared/training/starter/exercises.ts): moves.test.ts fails when one
// is missing, `npm run figures:check` when one couldn't be done for real (check.ts).
import type { Move } from './types.ts'
import { squats } from './moves/squats.ts'
import { oneLegs } from './moves/onelegs.ts'
import { lunges } from './moves/lunges.ts'
import { hinges } from './moves/hinges.ts'
import { bridges } from './moves/bridges.ts'
import { legs } from './moves/legs.ts'
import { pushes } from './moves/pushes.ts'
import { pushups } from './moves/pushups.ts'
import { supports } from './moves/supports.ts'
import { ringPushups } from './moves/ringpushups.ts'
import { presses } from './moves/presses.ts'
import { handstands } from './moves/handstands.ts'
import { balances } from './moves/balances.ts'
import { planches } from './moves/planches.ts'
import { raises } from './moves/raises.ts'
import { arms } from './moves/arms.ts'
import { rows } from './moves/rows.ts'
import { barRows } from './moves/barrows.ts'
import { pulls } from './moves/pulls.ts'
import { overBar } from './moves/overbar.ts'
import { levers } from './moves/levers.ts'
import { backLevers } from './moves/backlevers.ts'
import { rotation } from './moves/rotation.ts'
import { grips } from './moves/grips.ts'
import { brace } from './moves/brace.ts'
import { core } from './moves/core.ts'
import { lsits } from './moves/lsits.ts'
import { dragonflags } from './moves/dragonflags.ts'
import { flags } from './moves/flags.ts'

export const moves: Record<string, Move> = {
  ...squats,
  ...oneLegs,
  ...lunges,
  ...hinges,
  ...bridges,
  ...legs,
  ...pushes,
  ...pushups,
  ...supports,
  ...ringPushups,
  ...presses,
  ...handstands,
  ...balances,
  ...planches,
  ...raises,
  ...arms,
  ...rows,
  ...barRows,
  ...pulls,
  ...overBar,
  ...levers,
  ...backLevers,
  ...rotation,
  ...grips,
  ...brace,
  ...core,
  ...lsits,
  ...dragonflags,
  ...flags,
}
