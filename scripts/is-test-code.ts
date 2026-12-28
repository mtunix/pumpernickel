// Which files are test code, by their path from the repository's root: the architecture check exempts them
// (scripts/architecture.test.ts), and the red check runs today's on the code of before (scripts/red-check.ts).

/** A test file or a helper only tests use (all of e2e/ and standalone/e2e/). */
export const isTestCode = (file: string) =>
  /\.test\.tsx?$/.test(file) ||
  /(^|\/)(test-[\w-]+|fake-[\w-]+|fixture-zip)\.tsx?$/.test(file) ||
  /(^|\/)testing\//.test(file) ||
  /^(standalone\/)?e2e\//.test(file)
