// Before every test file, server and client (vite.config.ts): passwords and PINs hashed at a cheap scrypt cost. At the
// production cost each hash is ~80 ms of CPU (auth/passwords.ts), and the tests sign in, check PINs and hash dummies
// thousands of times: about a fifth of the suite's time went there. What the cost is in production is pinned in
// auth/passwords.test.ts; a hash of a lower cost than the tests' (N=2^8) is still one to be hashed again.
import { setCostForTests } from './auth/passwords.ts'

setCostForTests({ N: 2 ** 10, r: 8, p: 1 })
