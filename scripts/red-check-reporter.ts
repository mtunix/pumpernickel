// The red check's vitest reporter (scripts/red-check.ts copies it into the run's worktree): each test with what vitest's
// JSON reporter gives (its titles, state, errors, location) and two things that leaves out: how the source marks it
// (its mode: skip and todo are the source's own) and the error of the nearest suite around it (a describe's beforeAll
// that threw or timed out skips its tests with no error of their own, and the JSON reporter keeps only the file's
// errors). Written as JSON to the file RED_CHECK_REPORT names.
import { writeFileSync } from 'node:fs'
import type { Reporter, TestModule, TestSuite } from 'vitest/node'

/** What the reporter writes: per test file, its tests in the order they ran. */
export type RedCheckReport = {
  testResults: {
    /** The test file's absolute path. */
    name: string
    /** The file's own first error (an import that failed, a top-level hook), else ''. */
    message: string
    assertionResults: {
      ancestorTitles: string[]
      title: string
      status: 'passed' | 'failed' | 'skipped' | 'pending'
      /** How the source marks it: skip and todo (also skipIf, runIf) are the source's, run and only are not. */
      mode: 'run' | 'only' | 'skip' | 'todo'
      failureMessages: string[]
      location?: { line: number; column: number }
      /** The first error of the nearest describe around it that has one (its hook threw or timed out). */
      hookError?: string
    }[]
  }[]
}

type ReportedError = ReturnType<TestModule['errors']>[number]
const text = (error: ReportedError) => error.stack || `${error.name ?? 'Error'}: ${error.message}`

export default class RedCheckReporter implements Reporter {
  onTestRunEnd(modules: ReadonlyArray<TestModule>) {
    const report: RedCheckReport = {
      testResults: modules.map((module) => ({
        name: module.moduleId,
        message: module.errors().map(text)[0] ?? '',
        assertionResults: [...module.children.allTests()].map((test) => {
          const suites: TestSuite[] = []
          for (let parent = test.parent; parent.type === 'suite'; parent = parent.parent) suites.unshift(parent)
          const hookError = suites
            .toReversed()
            .flatMap((suite) => suite.errors())
            .map(text)[0]
          const result = test.result()
          return {
            ancestorTitles: suites.map((suite) => suite.name),
            title: test.name,
            status: result.state,
            mode: test.options.mode,
            failureMessages: (result.errors ?? []).map(text),
            ...(test.location ? { location: test.location } : {}),
            ...(hookError ? { hookError } : {}),
          }
        }),
      })),
    }
    writeFileSync(process.env.RED_CHECK_REPORT!, JSON.stringify(report))
  }
}
