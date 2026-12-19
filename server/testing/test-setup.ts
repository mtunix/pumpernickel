// Before every test file, server and client (vite.config.ts).
import { setCostForTests } from '../auth/passwords.ts'

// Passwords and PINs hashed at a cheap scrypt cost. At the production cost each hash is ~80 ms of CPU
// (auth/passwords.ts), and the tests sign in, check PINs and hash dummies thousands of times: about a fifth of the
// suite's time went there. What the cost is in production is pinned in auth/passwords.test.ts; a hash of a lower cost
// than the tests' (N=2^8) is still one to be hashed again.
setCostForTests({ N: 2 ** 10, r: 8, p: 1 })

// vi.waitFor keeps trying for 5 s, not its own 1 s (which no setting changes): a page saves 800 ms after typing
// (TrainingPage), and that and the request checking it don't fit in 1 s on a busy machine. 5 s, as Testing Library's
// waits (client/testing/test-setup.ts). A vi.waitFor given a time of its own keeps it.
const waitFor = vi.waitFor
vi.waitFor = ((callback, options) =>
  waitFor(callback, { timeout: 5_000, ...(typeof options === 'number' ? { timeout: options } : options) })) as typeof vi.waitFor
