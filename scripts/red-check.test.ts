import { execFileSync, spawn } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  changesIn,
  isChanged,
  judge,
  linesOutside,
  parseArguments,
  redCheck,
  summarize,
  testShape,
  touches,
  type Judgement,
  type RedCheckReport,
  type TestShape,
} from './red-check.ts'

// A real report of red-check-reporter.ts (vitest 5, --includeTaskLocation) of seven probe files run in a red check's
// worktree, its stacks cut to the message, the first frame and the frames in the repository, its paths made neutral.
const report = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/red-check-report.json'), 'utf8')) as RedCheckReport
const dir = '/tmp/pumpernickel-red-check-Qx1y2z'
const hookTimeout =
  'HookTimeoutError: Hook timed out in 20ms. If this is a long-running hook, pass a timeout value as the last argument or configure it globally with "hookTimeout".'

describe('judging a run on the old code', () => {
  const judged = judge(report, dir, { changed: () => true, helpers: new Set(['server/testing/fake-holidays.ts']) })
  // The report but the hook that timed out before the helper's test, in its file: that would make the test's failure
  // a timeout.
  const timely: RedCheckReport = {
    testResults: report.testResults.map((file) => ({
      ...file,
      assertionResults: file.assertionResults.filter(({ title }) => title !== 'waits for the database'),
    })),
  }
  const of = (file: string) => judged.filter((judgement) => judgement.file === file).map(({ file: _, changed: __, ...rest }) => rest)

  test('a failure is red, a missing module, function, class or component red-import, a pass green, a skip or todo skipped', () => {
    expect(of('server/training/holidays.test.ts')).toEqual([
      { name: 'a test file is test code', verdict: 'green' },
      { name: 'keeping apart > a session on a holiday is kept apart', verdict: 'red', why: 'AssertionError: expected false to deeply equal true', line: 10 },
      {
        name: 'keeping apart > the function is there',
        verdict: 'red-import',
        why: 'TypeError: (0 , __vite_ssr_import_0__.keptApart) is not a function',
        line: 14,
      },
      { name: 'keeping apart > the namespace has it', verdict: 'red-import', why: 'TypeError: __vite_ssr_import_1__.Holiday is not a constructor', line: 18 },
      { name: 'a.test.ts is test code', verdict: 'green' },
      { name: 'b.ts is test code', verdict: 'red', why: 'AssertionError: expected false to be true // Object.is equality', line: 23 },
      { name: 'reads a property of nothing', verdict: 'red', why: "TypeError: Cannot read properties of undefined (reading 'apart')", line: 28 },
      {
        name: 'waits for the old code',
        // A timeout says nothing either way (the machine may be busy), never red; a message of several lines is joined.
        verdict: 'timeout',
        why: 'TestTimeoutError: Test timed out in 20ms. If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".',
        line: 31,
      },
      { name: 'not yet', verdict: 'skipped' },
      { name: 'later', verdict: 'skipped' },
    ])
    expect(of('client/training/HolidayCard.test.tsx')).toEqual([
      {
        name: 'the holiday card shows',
        verdict: 'red-import',
        why: "Error: Element type is invalid: expected a string (for built-in components) or a class/function (for composite components) but got: undefined. You likely forgot to export your component from the file it's defined in, or you might have mixed up default and named imports.",
      },
    ])
    expect(of('server/training/holiday-plans.test.ts')).toEqual([
      {
        name: '(the whole file)',
        verdict: 'red-import',
        why: "Error: Cannot find module './holiday-plans.ts' imported from server/training/holiday-plans.test.ts",
      },
    ])
  })

  test("a test skipped because a hook around it threw is red for the hook's reason, or timeout if the hook timed out; a .skip stays skipped", () => {
    expect(of('server/training/holiday-databases.test.ts')).toEqual([
      { name: 'SQLite > a holiday is stored', verdict: 'red', why: 'Error: no such table: holidays', line: 5 },
      { name: 'SQLite > a holiday is moved', verdict: 'skipped' },
      { name: 'PGlite > a holiday is stored', verdict: 'red', why: 'Error: no such table: holidays', line: 5 },
      { name: 'PGlite > a holiday is moved', verdict: 'skipped' },
      { name: 'slow setup > waits for the database', verdict: 'timeout', why: hookTimeout, line: 15 },
      {
        name: 'the helper finds the holiday',
        verdict: 'timeout', // after the hook that timed out: its work may still run
        why: 'after "slow setup > waits for the database" timed out in this file (its work may still run): Error: no holiday on 2027-01-06',
        line: 25,
      },
    ])
    expect(of('server/training/holiday-schema.test.ts')).toEqual([
      { name: 'a holiday is stored', verdict: 'red', why: 'Error: no such table: holidays', line: 1 },
    ])
    expect(of('server/training/holiday-list.test.ts')).toEqual([{ name: 'a holiday is listed', verdict: 'timeout', why: hookTimeout, line: 1 }])
  })

  test("a failure whose first frame in the repository is in a helper copied in as it is now is red-helper: maybe for the helper's sake; else red", () => {
    const helperTest = (helpers?: Set<string>) =>
      judge(timely, dir, { changed: () => true, helpers }).find((judgement) => judgement.name === 'the helper finds the holiday')
    expect(helperTest(new Set(['server/testing/fake-holidays.ts']))).toMatchObject({ verdict: 'red-helper', why: 'Error: no holiday on 2027-01-06', line: 25 })
    expect(helperTest()).toMatchObject({ verdict: 'red', why: 'Error: no holiday on 2027-01-06', line: 25 })
  })

  test('a test the report skips though the source runs it, with no hook or file error, skipped itself (ctx.skip()); one never finished is unexplained', () => {
    const skipped: RedCheckReport = {
      testResults: [
        {
          name: `${dir}/server/a.test.ts`,
          message: '',
          assertionResults: [
            { ancestorTitles: [], title: 'skipped by ctx.skip()', status: 'skipped', mode: 'run', failureMessages: [], location: { line: 1, column: 1 } },
            { ancestorTitles: [], title: 'never finished', status: 'pending', mode: 'run', failureMessages: [], location: { line: 2, column: 1 } },
          ],
        },
      ],
    }
    expect(judge(skipped, dir, { changed: () => true }).map((judgement) => judgement.verdict)).toEqual(['skipped', 'unexplained'])
  })

  test('after a test of a file timed out there, changed or not, its later failures are timeouts: its work may still run and spoil them', () => {
    // A PGlite test that timed out goes on writing; the next one reads its rows (on this machine: 4006 kcal, not 2985).
    const test = (title: string, line: number, failure?: string) => ({
      ancestorTitles: ['TDEE'],
      title,
      status: failure ? ('failed' as const) : ('passed' as const),
      mode: 'run' as const,
      failureMessages: failure ? [`${failure}\n    at ${dir}/server/energy/tdee.test.ts:${line + 1}:5`] : [],
      location: { line, column: 3 },
    })
    const polluted: RedCheckReport = {
      testResults: [
        {
          name: `${dir}/server/energy/tdee.test.ts`,
          message: '',
          assertionResults: [
            test('before it', 3, 'AssertionError: expected 2400 to be 2500 // Object.is equality'),
            test('an old slow one', 7, 'TestTimeoutError: Test timed out in 5000ms.'),
            test('the new one', 11, 'AssertionError: expected 4006 to be 2985 // Object.is equality'),
            test('one more', 15, 'TypeError: (0 , __vite_ssr_import_0__.tdee) is not a function'),
            test('a later pass', 19),
          ],
        },
        {
          name: `${dir}/server/energy/other.test.ts`,
          message: '',
          assertionResults: [
            {
              ...test('elsewhere', 3, 'AssertionError: expected 1 to be 2'),
              failureMessages: [`AssertionError: expected 1 to be 2\n    at ${dir}/server/energy/other.test.ts:4:5`],
            },
          ],
        },
      ],
    }
    const after = 'after "TDEE > an old slow one" timed out in this file (its work may still run):'
    expect(judge(polluted, dir, { changed: () => true }).map(({ name, verdict, why, line }) => ({ name, verdict, why, line }))).toEqual([
      { name: 'TDEE > before it', verdict: 'red', why: 'AssertionError: expected 2400 to be 2500 // Object.is equality', line: 4 },
      { name: 'TDEE > an old slow one', verdict: 'timeout', why: 'TestTimeoutError: Test timed out in 5000ms.', line: 8 },
      { name: 'TDEE > the new one', verdict: 'timeout', why: `${after} AssertionError: expected 4006 to be 2985 // Object.is equality`, line: 12 },
      { name: 'TDEE > one more', verdict: 'timeout', why: `${after} TypeError: (0 , __vite_ssr_import_0__.tdee) is not a function`, line: 16 },
      { name: 'TDEE > a later pass', verdict: 'green', why: undefined, line: undefined },
      { name: 'TDEE > elsewhere', verdict: 'red', why: 'AssertionError: expected 1 to be 2', line: 4 },
    ])
  })

  test("whether a test is new or changed is asked by its file, its location and which of that location's tests it is", () => {
    const asked: string[] = []
    judge(report, dir, {
      changed: (file, location, nth) => {
        asked.push(location && nth ? `${file}:${location.line}:${location.column} ${nth.index + 1}/${nth.of}` : file)
        return false
      },
    })
    expect(asked).toContain('server/training/holidays.test.ts:22:33 1/2') // test.each: its call, for each row
    expect(asked).toContain('server/training/holidays.test.ts:22:33 2/2')
    expect(asked).toContain('server/training/holiday-databases.test.ts:8:3 2/2') // describe.each's second row
    expect(asked).toContain('server/training/holiday-plans.test.ts') // a whole-file failure: by the file
  })
})

describe('the lines a diff changed', () => {
  test('from git diff -U0: the added and changed lines of the file now, and a deletion as the point between two lines', () => {
    const diff = [
      'diff --git a/server/x.test.ts b/server/x.test.ts',
      'index 1111111..2222222 100644',
      '--- a/server/x.test.ts',
      '+++ b/server/x.test.ts',
      "@@ -3,0 +4,2 @@ test('a', () => {",
      '+  expect(1).toBe(1)',
      '+  expect(2).toBe(2)',
      '@@ -10 +12 @@',
      '-  old',
      '+  new',
      '@@ -20,2 +21,0 @@',
      '-  gone',
      '-  gone too',
    ].join('\n')
    expect(changesIn(diff)).toEqual([
      { from: 4, to: 5 },
      { from: 12, to: 12 },
      { from: 21.5, to: 21.5 },
    ])
  })

  test('a test is touched by a change inside its lines, or a deletion between two of them; not by one next to it', () => {
    const test = [{ from: 18, to: 21 }]
    expect(touches(test, [{ from: 21, to: 23 }])).toBe(true)
    expect(touches(test, [{ from: 20.5, to: 20.5 }])).toBe(true)
    expect(touches(test, [{ from: 21.5, to: 21.5 }])).toBe(false)
    expect(touches(test, [{ from: 22, to: 30 }])).toBe(false)
    expect(touches(test, [])).toBe(false)
  })

  test('the changed lines outside every test are counted; deletions, blank lines and comments are not', () => {
    const text = ['const a = 1', 'const b = 2', '', '', '', '', '', '', '', '', '  // why', '', 'const c = 3']
    const changes = [
      { from: 1, to: 3 },
      { from: 9, to: 13 },
      { from: 15.5, to: 15.5 },
    ]
    expect(linesOutside(changes, [{ from: 2, to: 10 }], text)).toBe(2) // 1 and 13
  })
})

describe("a test's shape, from where vitest says it is", () => {
  const source = [
    'const rows = [', // 1
    "  ['a', 1],",
    "  ['b', 2],",
    ']',
    '', // 5
    "test('one', () => {",
    '  expect(1).toBe(1)',
    '})',
    '',
    "describe('group', () => {", // 10
    "  test.each(rows)('%s is %d', (name, n) => {",
    '    expect(n).toBeGreaterThan(0)',
    '  })',
    "  test.skip('later', () => {})",
    '  const local = [1, 2] as const', // 15
    "  test.for(local)('%d', (n) => {",
    '    expect(n).toBeTruthy()',
    '  })',
    '})',
    '', // 20
    'describe.each(databases())("%s", (db) => {',
    '  test.each([',
    "    ['x'],",
    "    ['y'],",
    "  ])('stores %s', (value) => {", // 25
    '    expect(db).toBeTruthy()',
    '  })',
    '})',
    "test.each([...rows, ['c', 3]])('spread %s', () => {})",
  ].join('\n')
  const shapeOf = testShape(source, 'server/x.test.ts')

  test('a test is its call, from its name to its closing parenthesis', () => {
    expect(shapeOf({ line: 6, column: 1 })).toEqual({ common: [{ from: 6, to: 8 }], tables: [], covers: [{ from: 6, to: 8 }] })
    expect(shapeOf({ line: 14, column: 8 })?.common).toEqual([{ from: 14, to: 14 }]) // test.skip: vitest points at skip
  })

  test("a table's test (vitest points at the call of the rows' function, or at test.each): its name and function, and each row", () => {
    const shape: TestShape = {
      common: [
        { from: 11, to: 11 }, // test.each
        { from: 11, to: 11 }, // '%s is %d'
        { from: 11, to: 13 }, // its function
      ],
      tables: [
        {
          at: 11,
          rows: [
            { from: 2, to: 2 },
            { from: 3, to: 3 },
          ],
          lines: [
            { from: 11, to: 11 },
            { from: 1, to: 4 },
          ],
        },
      ],
      covers: [
        { from: 11, to: 13 },
        { from: 11, to: 11 },
        { from: 1, to: 4 },
      ],
    }
    expect(shapeOf({ line: 11, column: 18 })).toEqual(shape)
    expect(shapeOf({ line: 11, column: 3 })).toEqual(shape)
  })

  test("a table declared in a describe is followed there; a describe's table comes before the test's own", () => {
    expect(shapeOf({ line: 16, column: 18 })?.tables).toEqual([
      {
        at: 16,
        rows: [
          { from: 15, to: 15 },
          { from: 15, to: 15 },
        ],
        lines: [
          { from: 16, to: 16 },
          { from: 15, to: 15 },
        ],
      },
    ])
    expect(shapeOf({ line: 22, column: 3 })?.tables).toEqual([
      { at: 21, lines: [{ from: 21, to: 21 }] }, // databases(): rows unknown
      {
        at: 22,
        rows: [
          { from: 23, to: 23 },
          { from: 24, to: 24 },
        ],
        lines: [{ from: 22, to: 25 }],
      },
    ])
  })

  test('rows with a spread are no array to count', () => {
    expect(shapeOf({ line: 29, column: 31 })?.tables).toEqual([
      {
        at: 29,
        lines: [
          { from: 29, to: 29 },
          { from: 1, to: 4 },
        ],
      },
    ])
  })

  test('a place that is no call, or no place in the file, is none', () => {
    expect(shapeOf({ line: 5, column: 1 })).toBeUndefined()
    expect(shapeOf({ line: 99, column: 1 })).toBeUndefined()
    expect(shapeOf({ line: 6, column: 80 })).toBeUndefined()
  })
})

describe('whether the nth test at a location is changed', () => {
  // test.each([…3 rows…]) inside describe.each(databases()) of 2 rows: 6 tests, describe row ⌊n / 3⌋, test row n mod 3.
  const shape: TestShape = {
    common: [{ from: 10, to: 12 }],
    tables: [
      { at: 1, lines: [{ from: 1, to: 1 }] },
      {
        at: 5,
        rows: [
          { from: 6, to: 6 },
          { from: 7, to: 7 },
          { from: 8, to: 8 },
        ],
        lines: [{ from: 5, to: 9 }],
      },
    ],
    covers: [],
  }
  const changedOf = (changes: { from: number; to: number }[], of = 6) => Array.from({ length: of }, (_, index) => isChanged(shape, changes, { index, of }))

  test('a row added to a table: only its tests', () => {
    expect(changedOf([{ from: 8, to: 8 }]).map(({ changed }) => changed)).toEqual([false, false, true, false, false, true])
    expect(changedOf([{ from: 8, to: 8 }]).some(({ unmapped }) => unmapped)).toBe(false)
  })

  test("the test's name or function: all its tests", () => {
    expect(changedOf([{ from: 11, to: 11 }]).every(({ changed }) => changed)).toBe(true)
  })

  test("a table whose rows can't be told apart, touched: all its tests, said", () => {
    expect(changedOf([{ from: 1, to: 1 }])).toEqual(Array(6).fill({ changed: true, unmapped: true }))
  })

  test('rows on one changed line: all of them count, said; a row on a line of its own is told apart', () => {
    const oneLine: TestShape = {
      common: [{ from: 10, to: 12 }],
      tables: [
        {
          at: 5,
          rows: [
            { from: 5, to: 5 },
            { from: 5, to: 5 },
            { from: 6, to: 6 },
          ],
          lines: [{ from: 5, to: 7 }],
        },
      ],
      covers: [],
    }
    const of = (changes: { from: number; to: number }[]) => [0, 1, 2].map((index) => isChanged(oneLine, changes, { index, of: 3 }))
    expect(of([{ from: 5, to: 5 }])).toEqual([
      { changed: true, unmapped: true },
      { changed: true, unmapped: true },
      { changed: false, unmapped: false },
    ])
    expect(of([{ from: 6, to: 6 }])).toEqual([
      { changed: false, unmapped: false },
      { changed: false, unmapped: false },
      { changed: true, unmapped: false },
    ])
  })

  test("tests that don't add up to the rows: all count if a table is touched, said", () => {
    expect(changedOf([{ from: 8, to: 8 }], 7)).toEqual(Array(7).fill({ changed: true, unmapped: true }))
    expect(changedOf([{ from: 20, to: 20 }], 7)).toEqual(Array(7).fill({ changed: false, unmapped: false }))
  })
})

describe('the summary', () => {
  const holidays = 'server/training/holidays.test.ts'
  const judgements: Judgement[] = [
    {
      file: holidays,
      name: 'keeping apart > a session on a holiday is kept apart',
      verdict: 'red',
      changed: true,
      why: 'AssertionError: expected false to be true',
      line: 10,
    },
    {
      file: holidays,
      name: 'keeping apart > the function is there',
      verdict: 'red-import',
      changed: true,
      why: 'TypeError: keptApart is not a function',
      line: 14,
    },
    { file: holidays, name: "the plan's days", verdict: 'green', changed: true },
    { file: holidays, name: 'not yet', verdict: 'skipped', changed: true },
    { file: holidays, name: 'an old test', verdict: 'green', changed: false },
    { file: holidays, name: 'another old test', verdict: 'green', changed: false },
    { file: holidays, name: 'an old test that the change made pass', verdict: 'red', changed: false, why: 'AssertionError: expected 1 to be 2' },
    { file: 'shared/a.test.ts', name: '(the whole file)', verdict: 'red-import', changed: true, why: "Cannot find module './a.ts'" },
  ]

  test('lists each new or changed test by file, counts the unchanged ones, notes, and fails on a green one, saying how to allow it', () => {
    const notes = new Map([
      [holidays, ["2 changed lines touch no test (a helper, a constant, a hook, an import?): the tests that use them aren't judged for it"]],
    ])
    expect(summarize(judgements, { files: [holidays, 'shared/a.test.ts'], allowGreen: [], notes })).toEqual({
      code: 1,
      lines: [
        'server/training/holidays.test.ts',
        '  red         keeping apart > a session on a holiday is kept apart',
        '                AssertionError: expected false to be true (line 10)',
        '  red-import  keeping apart > the function is there',
        '                TypeError: keptApart is not a function (line 14)',
        "  green       the plan's days",
        '  skipped     not yet',
        '  3 unchanged tests, not judged: 1 red, 2 green',
        "  2 changed lines touch no test (a helper, a constant, a hook, an import?): the tests that use them aren't judged for it",
        '',
        'shared/a.test.ts',
        '  red-import  (the whole file)',
        "                Cannot find module './a.ts'",
        '',
        '5 new or changed tests: 1 red, 2 red-import, 1 green, 1 skipped.',
        'Check by hand that each red-import fails for the reason the change gives (a module or export it adds).',
        'FAIL: 1 test passes on the old code, so it proves nothing about the change. Make it fail without the change;',
        'if a test only pins what the old code did already (a refactor), allow it:',
        "  --allow-green 'the plan'\\''s days'",
      ],
    })
  })

  test('a green test allowed by its name passes', () => {
    const { code, lines } = summarize(judgements, { files: [holidays, 'shared/a.test.ts'], allowGreen: ["the plan's days", 'no such test'] })
    expect(code).toBe(0)
    expect(lines).toContain("  green       the plan's days (allowed)")
    expect(lines).toContain("--allow-green 'no such test' names no green test.")
    expect(lines.at(-1)).toBe('OK: no new or changed test passes on the old code, but the 1 allowed.')
  })

  test('a new test that timed out or was skipped for no reason, or a file the old config did not take, could not be judged: exit 2', () => {
    const { code, lines } = summarize(
      [
        { file: holidays, name: 'slow', verdict: 'timeout', changed: true, why: 'TestTimeoutError: Test timed out in 5000ms.' },
        { file: holidays, name: 'skipped there', verdict: 'unexplained', changed: true },
        { file: holidays, name: 'an old slow one', verdict: 'timeout', changed: false },
      ],
      { files: [holidays, 'client/new/a.test.tsx'], allowGreen: [] },
    )
    expect(code).toBe(2)
    expect(lines).toEqual([
      'server/training/holidays.test.ts',
      '  timeout     slow',
      '                TestTimeoutError: Test timed out in 5000ms.',
      '  unexplained skipped there',
      '  1 unchanged test, not judged: 1 timeout',
      '',
      'client/new/a.test.tsx',
      "  not taken by the old config: vitest ran nothing of it there, so its tests can't be judged",
      '',
      '2 new or changed tests: 1 timeout, 1 unexplained.',
      'COULD NOT JUDGE: 1 test timed out on the old code (under load?), which says nothing either way: run the check again.',
      'COULD NOT JUDGE: 1 test was skipped on the old code for no reason the report gives.',
      'COULD NOT JUDGE: 1 test file was not taken by the old config.',
    ])
  })

  test('a green test fails the check even when another could not be judged; a red-helper is listed apart', () => {
    const { code, lines } = summarize(
      [
        { file: holidays, name: 'green', verdict: 'green', changed: true },
        { file: holidays, name: 'slow', verdict: 'timeout', changed: true },
        { file: holidays, name: 'through a helper', verdict: 'red-helper', changed: true, why: 'Error: no holiday' },
      ],
      { files: [holidays], allowGreen: [] },
    )
    expect(code).toBe(1)
    expect(lines).toContain('Check by hand that each red-helper fails for the change, not for a test helper changed with it (its first frame is in one).')
  })

  test('files whose tests are all unchanged: nothing to judge, nothing fails', () => {
    const { code, lines } = summarize([{ file: holidays, name: 'an old test', verdict: 'green', changed: false }], { files: [holidays], allowGreen: [] })
    expect(code).toBe(0)
    expect(lines.at(-1)).toBe('No test was added or changed in these files (a change outside every test counts for none): nothing to judge.')
  })
})

describe('the arguments', () => {
  test('a base, green tests allowed by name, and test files', () => {
    expect(parseArguments(['--base', 'dev', '--allow-green', 'a > b', 'x.test.ts', '--allow-green', 'c', 'y.test.ts'])).toEqual({
      base: 'dev',
      exact: false,
      allowGreen: ['a > b', 'c'],
      files: ['x.test.ts', 'y.test.ts'],
      help: false,
    })
    expect(parseArguments(['--base-exact', 'abc1234'])).toMatchObject({ base: 'abc1234', exact: true })
    expect(parseArguments([])).toEqual({ base: undefined, exact: false, allowGreen: [], files: [], help: false })
    expect(parseArguments(['-h'])).toMatchObject({ help: true })
  })

  test('an unknown option, one without its value, or both bases, is an error', () => {
    expect(parseArguments(['--bse', 'dev'])).toEqual({ error: expect.stringContaining('--bse') })
    expect(parseArguments(['--base'])).toEqual({ error: expect.stringContaining('--base') })
    expect(parseArguments(['--base', 'dev', '--base-exact', 'dev'])).toEqual({ error: 'give --base or --base-exact, not both' })
  })
})

// The check with real git in a repository of its own, and a fake vitest: a real one inside this run would wait for
// the test lock this run holds.
describe('the check', () => {
  const quiet = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null']
  const sumTest = [
    "import { sum } from './sum.ts'", // 1
    '',
    "test('adds nothing to zero', () => {",
    '  expect(sum(0, 0)).toBe(0)',
    '})', // 5
    '',
  ]
  const worktreesOf = (root: string) => execFileSync('git', ['-C', root, 'worktree', 'list', '--porcelain'], { encoding: 'utf8' })
  const linux = existsSync('/proc/self/stat')
  /** A process's start, in clock ticks after boot: /proc/<pid>/stat's 22nd field (after its name, in parentheses). */
  const startOf = (pid: number) => readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1)!.split(' ')[19]

  function repository() {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'pumpernickel-red-check-test-')))
    onTestFinished(() => rmSync(root, { recursive: true, force: true }))
    const git = (...args: string[]) => execFileSync('git', ['-C', root, ...quiet, ...args], { encoding: 'utf8' })
    const write = (file: string, text: string) => {
      mkdirSync(join(root, file, '..'), { recursive: true })
      writeFileSync(join(root, file), text)
    }
    git('init', '-q', '-b', 'main')
    write('.gitignore', 'node_modules\n')
    write('vite.config.ts', "export default { test: { globalSetup: ['scripts/test-lock.ts'] } }\n")
    write('node_modules/vitest/vitest.mjs', '')
    write('src/sum.ts', 'export const sum = (a: number, b: number) => a - b\n')
    write('src/sum.test.ts', sumTest.join('\n'))
    write('src/testing/numbers.ts', 'export const five = 5\n')
    git('add', '.')
    git('commit', '-q', '-m', 'Subtract')
    // The fix and its tests, not committed: one red, one green, a new file; a constant no test is; a helper changed.
    write('src/sum.ts', 'export const sum = (a: number, b: number) => a + b\n')
    write(
      'src/sum.test.ts',
      [
        ...sumTest,
        "test('adds two numbers', () => {", // 7
        '  expect(sum(1, 2)).toBe(3)',
        '})',
        '', // 10
        "test('adds zero', () => {",
        '  expect(sum(5, 0)).toBe(5)',
        '})',
        '',
        'const big = 100', // 15
        '',
      ].join('\n'),
    )
    write(
      'src/twice.test.ts',
      ["import { sum } from './sum.ts'", '', "test('adds a number to itself', () => {", '  expect(sum(2, 2)).toBe(4)', '})', ''].join('\n'),
    )
    write('src/testing/numbers.ts', 'export const five = 5\nexport const six = 6\n')
    return { root, git, write }
  }

  type Seen = { dir: string; files: string[]; sum: string; test: string; helper: string; reporter: boolean; linked: boolean; worktrees: string }

  const result = (dir: string, file: string, title: string, line: number, failure?: string) => ({
    ancestorTitles: [],
    title,
    status: failure ? ('failed' as const) : ('passed' as const),
    mode: 'run' as const,
    failureMessages: failure ? [`${failure}\n    at ${join(dir, file)}:${line + 1}:21`] : [],
    location: { line, column: 1 },
  })

  /** A vitest that records what its worktree holds and answers what the old sum does with the tests of the repository. */
  function fakeVitest(root: string, seen: Seen[] = []) {
    return async (dir: string, files: string[], reportFile: string) => {
      const read = (file: string) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), 'utf8') : '')
      seen.push({
        dir,
        files,
        sum: read('src/sum.ts'),
        test: read('src/sum.test.ts'),
        helper: read('src/testing/numbers.ts'),
        reporter: existsSync(join(dir, '.red-check-reporter.ts')),
        linked: lstatSync(join(dir, 'node_modules')).isSymbolicLink() && realpathSync(join(dir, 'node_modules')) === join(root, 'node_modules'),
        worktrees: worktreesOf(root),
      })
      const all: Record<string, RedCheckReport['testResults'][number]['assertionResults']> = {
        'src/sum.test.ts': [
          result(dir, 'src/sum.test.ts', 'adds nothing to zero', 3),
          result(dir, 'src/sum.test.ts', 'adds two numbers', 7, 'AssertionError: expected -1 to be 3 // Object.is equality'),
          result(dir, 'src/sum.test.ts', 'adds zero', 11),
        ],
        'src/add.test.ts': [result(dir, 'src/add.test.ts', 'adds nothing to zero', 3)],
        'src/twice.test.ts': [result(dir, 'src/twice.test.ts', 'adds a number to itself', 3, 'AssertionError: expected 0 to be 4 // Object.is equality')],
      }
      const report: RedCheckReport = {
        testResults: files.filter((file) => all[file]).map((file) => ({ name: join(dir, file), message: '', assertionResults: all[file] })),
      }
      writeFileSync(reportFile, JSON.stringify(report))
    }
  }

  test("runs the changed tests and their helpers, as they are now, on the last commit's code, then removes its worktree", async () => {
    const { root } = repository()
    const seen: Seen[] = []
    const said: string[] = []
    const code = await redCheck([], { cwd: join(root, 'src'), runVitest: fakeVitest(root, seen), say: (line) => said.push(line) })

    expect(seen).toHaveLength(1)
    const [{ dir, ...run }] = seen
    expect(run).toEqual({
      files: ['src/sum.test.ts', 'src/twice.test.ts'],
      sum: 'export const sum = (a: number, b: number) => a - b\n',
      test: readFileSync(join(root, 'src/sum.test.ts'), 'utf8'),
      helper: 'export const five = 5\nexport const six = 6\n',
      reporter: true,
      linked: true,
      worktrees: expect.stringMatching(
        new RegExp(`worktree ${dir}\\n[^]*locked red-check pid ${process.pid}${linux ? ` start ${startOf(process.pid)}` : ''}\\n`),
      ),
    })
    expect(existsSync(dir)).toBe(false)
    expect(worktreesOf(root)).not.toContain(dir)
    expect(said[0]).toMatch(/^red-check: base HEAD \([0-9a-f]{7} Subtract\), as the working tree has changes not committed\.$/)
    expect(said).toContain('Test helpers, as they are now: src/testing/numbers.ts')
    expect(said).toContain('  red         adds two numbers')
    expect(said).toContain('  green       adds zero')
    expect(said).toContain('  1 unchanged test, not judged: 1 green')
    expect(said).toContain("  1 changed line touches no test (a helper, a constant, a hook, an import?): the tests that use them aren't judged for it")
    expect(said).toContain('  red         adds a number to itself') // the new file's
    expect(code).toBe(1)
    expect(await redCheck(['--allow-green', 'adds zero'], { cwd: root, runVitest: fakeVitest(root), say: () => {} })).toBe(0)
  })

  test('with everything committed, the base is the commit before; a stray untracked file changes nothing', async () => {
    const { root, git, write } = repository()
    git('add', '.')
    git('commit', '-q', '-m', 'Add')
    write('notes.txt', 'to do\n')
    const seen: Seen[] = []
    const said: string[] = []
    await redCheck(['src/sum.test.ts'], { cwd: root, runVitest: fakeVitest(root, seen), say: (line) => said.push(line) })
    expect(said[0]).toMatch(/^red-check: base HEAD~1 \([0-9a-f]{7} Subtract\), as the working tree is committed\.$/)
    expect(seen[0].sum).toBe('export const sum = (a: number, b: number) => a - b\n')
  })

  test('--base is where the branch left that ref (their merge-base); --base-exact is the ref itself', async () => {
    const { root, git, write } = repository()
    git('add', '.')
    git('commit', '-q', '-m', 'Add')
    const branched = git('rev-parse', '--short', 'HEAD').trim()
    git('checkout', '-q', '-b', 'topic')
    write('src/twice.test.ts', readFileSync(join(root, 'src/twice.test.ts'), 'utf8') + "test('twice', () => {})\n")
    git('commit', '-q', '-am', 'Twice')
    git('checkout', '-q', 'main')
    write('src/sum.test.ts', `${readFileSync(join(root, 'src/sum.test.ts'), 'utf8')}// main moves on\n`)
    write('src/sum.ts', '// main moves on\n')
    git('commit', '-q', '-am', 'Move on')
    git('checkout', '-q', 'topic')

    const seen: Seen[] = []
    const said: string[] = []
    await redCheck(['--base', 'main'], { cwd: root, runVitest: fakeVitest(root, seen), say: (line) => said.push(line) })
    expect(said[0]).toBe(`red-check: base the merge-base of HEAD and main (${branched} Add).`)
    expect(seen[0].files).toEqual(['src/twice.test.ts']) // not main's newer sum.test.ts
    expect(seen[0].sum).toBe('export const sum = (a: number, b: number) => a + b\n')

    said.length = 0
    await redCheck(['--base-exact', 'main'], { cwd: root, runVitest: fakeVitest(root, []), say: (line) => said.push(line) })
    expect(said[0]).toMatch(/^red-check: base main \([0-9a-f]{7} Move on\), exactly as given\.$/)
  })

  test('a renamed test file is diffed against its old name: moved as it was, nothing in it is new', async () => {
    const { root, git } = repository()
    git('checkout', '-q', '--', 'src/sum.test.ts')
    rmSync(join(root, 'src/twice.test.ts'))
    git('mv', 'src/sum.test.ts', 'src/add.test.ts')
    const said: string[] = []
    expect(await redCheck([], { cwd: root, runVitest: fakeVitest(root), say: (line) => said.push(line) })).toBe(0)
    expect(said).toContain('Test files: src/add.test.ts (was src/sum.test.ts)')
    expect(said).toContain('  1 unchanged test, not judged: 1 green')
  })

  test('the worktree is removed when the run fails too, and when the check is stopped (130)', async () => {
    const { root } = repository()
    let made = ''
    const failing = async (dir: string) => {
      made = dir
      throw new Error('vitest broke')
    }
    await expect(redCheck([], { cwd: root, runVitest: failing, say: () => {} })).rejects.toThrow('vitest broke')
    expect(made).not.toBe('')
    expect(existsSync(made)).toBe(false)
    expect(worktreesOf(root)).not.toContain(made)
    expect(existsSync(join(root, 'node_modules/vitest/vitest.mjs'))).toBe(true) // the link went, not what it pointed to

    const stop = new AbortController()
    const said: string[] = []
    const stopped = async (dir: string) => {
      made = dir
      stop.abort()
    }
    expect(await redCheck([], { cwd: root, runVitest: stopped, say: (line) => said.push(line), signal: stop.signal })).toBe(130)
    expect(said.at(-1)).toBe('red-check: stopped.')
    expect(existsSync(made)).toBe(false)
    expect(worktreesOf(root)).not.toContain(made)
  })

  test("refuses a base whose vitest doesn't take the test lock, a file that is no test or is outside, and an unknown base", async () => {
    const { root, git, write } = repository()
    const said: string[] = []
    const say = (line: string) => said.push(line)
    const runVitest = async () => expect.fail('ran')
    write('vite.config.ts', 'export default {}\n')
    git('commit', '-q', '-m', 'No lock', '--', 'vite.config.ts')
    write('vite.config.ts', "export default { test: { globalSetup: ['scripts/test-lock.ts'] } }\n")
    expect(await redCheck([], { cwd: root, runVitest, say })).toBe(2)
    expect(said.at(-1)).toMatch(/takes no test lock/)
    expect(await redCheck(['src/sum.ts'], { cwd: root, runVitest, say })).toBe(2)
    expect(said.at(-1)).toMatch(/src\/sum\.ts is no vitest test file/)
    expect(await redCheck(['../elsewhere/x.test.ts'], { cwd: root, runVitest, say })).toBe(2)
    expect(said.at(-1)).toBe('red-check: ../elsewhere/x.test.ts is outside the repository.')
    expect(await redCheck(['/tmp/x.test.ts'], { cwd: root, runVitest, say })).toBe(2)
    expect(said.at(-1)).toBe('red-check: /tmp/x.test.ts is outside the repository.')
    expect(await redCheck(['--base', 'nowhere'], { cwd: root, runVitest, say })).toBe(2)
    expect(said.at(-1)).toMatch(/nowhere is no commit/)
    expect(worktreesOf(root).match(/^worktree /gm)).toHaveLength(1)
  })

  test('a file that failed as a whole is one red-import, its changed lines not counted: where its tests are, vitest never said', async () => {
    const { root } = repository()
    const wholeFile = async (dir: string, files: string[], reportFile: string) => {
      const message = `Error: Failed to resolve import "./sum.ts" from "src/sum.test.ts". Does the file exist?`
      const report: RedCheckReport = { testResults: files.map((file) => ({ name: join(dir, file), message, assertionResults: [] })) }
      writeFileSync(reportFile, JSON.stringify(report))
    }
    const said: string[] = []
    expect(await redCheck(['src/sum.test.ts'], { cwd: root, runVitest: wholeFile, say: (line) => said.push(line) })).toBe(0)
    expect(said.slice(-7)).toEqual([
      'src/sum.test.ts',
      '  red-import  (the whole file)',
      '                Error: Failed to resolve import "./sum.ts" from "src/sum.test.ts". Does the file exist?',
      '',
      '1 new or changed test: 1 red-import.',
      'Check by hand that each red-import fails for the reason the change gives (a module or export it adds).',
      'OK: no new or changed test passes on the old code.',
    ])
  })

  test("rows on one changed line can't be told apart: the check says so", async () => {
    const { root, git, write } = repository()
    const rowsTest = (rows: string) => `test.each([\n${rows}\n  [4],\n])('row %s', (n) => {\n  expect(n).toBeTruthy()\n})\n`
    write('src/rows.test.ts', rowsTest('  [1], [2],'))
    git('add', '.')
    git('commit', '-q', '-m', 'Rows')
    write('src/rows.test.ts', rowsTest('  [1], [3],')) // two rows on the line changed, one on a line of its own
    const rows = async (dir: string, files: string[], reportFile: string) => {
      const row = (title: string) => ({
        ...result(dir, 'src/rows.test.ts', title, 1, 'AssertionError: expected 0 to be truthy'),
        location: { line: 1, column: 1 },
      })
      const report: RedCheckReport = {
        testResults: [{ name: join(dir, 'src/rows.test.ts'), message: '', assertionResults: [row('row 1'), row('row 3'), row('row 4')] }],
      }
      writeFileSync(reportFile, JSON.stringify(report))
    }
    const said: string[] = []
    await redCheck(['src/rows.test.ts'], { cwd: root, runVitest: rows, say: (line) => said.push(line) })
    expect(said).toContain("  the rows of the table at line 1 share a changed line, so they can't be told apart: all of them are judged")
    expect(said).toContain('  red         row 1')
    expect(said).toContain('  red         row 3')
    expect(said).toContain('  1 unchanged test, not judged: 1 red') // row 4
  })

  test('a report vitest could not write whole (a full disk) is refused, saying so', async () => {
    const { root } = repository()
    let made = ''
    const cut = async (dir: string, _files: string[], reportFile: string) => {
      made = dir
      writeFileSync(reportFile, '')
    }
    const said: string[] = []
    expect(await redCheck([], { cwd: root, runVitest: cut, say: (line) => said.push(line) })).toBe(2)
    expect(said.at(-1)).toBe(
      `red-check: vitest's report ${made}/.red-check-report.json is not whole (Unexpected end of JSON input): is the disk full? (df -h ${tmpdir()})`,
    )
    expect(existsSync(made)).toBe(false)
  })

  test('no test file changed: nothing to check', async () => {
    const { root, git } = repository()
    git('checkout', '-q', '--', 'src/sum.test.ts', 'src/testing/numbers.ts')
    rmSync(join(root, 'src/twice.test.ts'))
    const said: string[] = []
    expect(await redCheck([], { cwd: root, runVitest: async () => expect.fail('ran'), say: (line) => said.push(line) })).toBe(0)
    expect(said.at(-1)).toMatch(/^No test file was added or changed since [0-9a-f]{7}: nothing to check\.$/)
  })

  function worktreeLockedBy(root: string, git: (...args: string[]) => string, reason: string) {
    const left = realpathSync(mkdtempSync(join(tmpdir(), 'pumpernickel-red-check-')))
    git('worktree', 'add', '--detach', '--quiet', '--lock', '--reason', reason, left, 'HEAD')
    symlinkSync(join(root, 'node_modules'), join(left, 'node_modules'))
    onTestFinished(() => {
      if (existsSync(left)) git('worktree', 'remove', '--force', '--force', left)
    })
    return left
  }

  /** A process that sleeps for a minute, gone when the test is. */
  async function sleeper(...args: string[]) {
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)', ...args])
    onTestFinished(() => void child.kill())
    await new Promise((resolve) => child.once('spawn', resolve))
    return child
  }

  test.runIf(existsSync('/proc/self/stat'))(
    "a lock's pid and start time tell a running check (in vitest, too) from a process that took its pid after it was killed",
    async () => {
      const { root, git } = repository()
      const other = await sleeper() // names no red-check: a check run inside another program, or a new process on an old pid
      const running = worktreeLockedBy(root, git, `red-check pid ${other.pid} start ${startOf(other.pid!)}`)
      const reused = worktreeLockedBy(root, git, `red-check pid ${other.pid} start ${Number(startOf(other.pid!)) - 1}`)
      const said: string[] = []
      await redCheck([], { cwd: root, runVitest: fakeVitest(root), say: (line) => said.push(line) })
      expect(said[0]).toBe(`red-check: removed ${reused}, left by a red check that was stopped (pid ${other.pid}).`)
      expect(existsSync(reused)).toBe(false)
      expect(existsSync(running)).toBe(true)
      expect(other.exitCode ?? other.signalCode).toBeNull() // not stopped: it is no vitest of the worktree
    },
  )

  test("a worktree a killed red check left goes at the next start, with a vitest still running there; a running check's stays", async () => {
    const { root, git } = repository()
    const leftBehind = (pid: number) => worktreeLockedBy(root, git, `red-check pid ${pid}`)
    const gone = leftBehind(2 ** 30) // above any pid_max: no such process
    const running = await sleeper('red-check')
    const kept = leftBehind(running.pid!) // a lock with no start time: a process there that names red-check
    // A vitest of the killed run, still holding the test lock: the program is that worktree's vitest.mjs.
    writeFileSync(join(root, 'node_modules/vitest/vitest.mjs'), 'setTimeout(() => {}, 60_000)\n')
    const orphan = spawn(process.execPath, [join(gone, 'node_modules/vitest/vitest.mjs')])
    onTestFinished(() => void orphan.kill())
    await new Promise((resolve) => orphan.once('spawn', resolve))
    const ended = new Promise((resolve) => orphan.once('exit', (_, signal) => resolve(signal)))

    const said: string[] = []
    await redCheck([], { cwd: root, runVitest: fakeVitest(root), say: (line) => said.push(line) })
    expect(said[0]).toBe(`red-check: removed ${gone}, left by a red check that was stopped (pid ${2 ** 30}).`)
    expect(existsSync(gone)).toBe(false)
    expect(worktreesOf(root)).not.toContain(gone)
    expect(existsSync(kept)).toBe(true)
    if (existsSync('/proc/self/cmdline')) expect(await ended).toBe('SIGTERM') // found by /proc on Linux only
  })
})
