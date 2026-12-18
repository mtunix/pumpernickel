// A fake import child for tests: the runner (import-runner.ts) talks to it as to import-child.ts, and the test says
// what the child does: progress, done (optionally with a foods.db to put in place), failure, a crash.
import { EventEmitter } from 'node:events'
import { copyFileSync } from 'node:fs'
import type { ImportProgress } from './import.ts'
import type { ImportJob, LaunchImport } from './import-runner.ts'

export class FakeImportChild extends EventEmitter {
  job: ImportJob
  killedWith: NodeJS.Signals | null = null
  constructor(job: ImportJob) {
    super()
    this.job = job
  }

  progress(progress: ImportProgress) {
    this.emit('message', { type: 'progress', progress })
  }

  /** Finishes; with `foodsDb` that file is copied to the job's output first, as the import's rename would. */
  succeed(foodsDb?: string) {
    if (foodsDb) copyFileSync(foodsDb, this.job.out)
    this.emit('message', { type: 'done', counts: { bls: 11, off: 10 }, maxRssMb: 90 })
    this.emit('exit', 0, null)
  }

  fail(error: string) {
    this.emit('message', { type: 'failed', error })
    this.emit('exit', 1, null)
  }

  crash(code: number | null, signal: NodeJS.Signals | null = null) {
    this.emit('exit', code, signal)
  }

  kill(signal: NodeJS.Signals = 'SIGTERM') {
    this.killedWith = signal
    queueMicrotask(() => this.emit('exit', null, signal))
    return true
  }
}

/** launch for createFoodImportRunner(); children: every child started, the last one is the running one. */
export function fakeImports() {
  const children: FakeImportChild[] = []
  const launch: LaunchImport = (job) => {
    const child = new FakeImportChild(job)
    children.push(child)
    return child
  }
  return { launch, children, last: () => children[children.length - 1] }
}
