// The files that still cast through unknown (eslint.config.js), each with how many such casts it has. The list only
// shrinks: a cast gone lowers its number or takes the file out, and new code gets none (scripts/lint-rules.test.ts
// compares it with the code).

/** The rule against `x as unknown as T`, an option of no-restricted-syntax. */
export const doubleCast = {
  selector: "TSAsExpression[expression.type='TSAsExpression'][expression.typeAnnotation.type='TSUnknownKeyword']",
  message: 'A cast through unknown turns the type check off: narrow the value, or type where it comes from.',
}

export const doubleCastExemptions: Record<string, number> = {
  'client/body/ProfilePage.tsx': 1,
  'client/training/figure/mesh.ts': 1,
  'client/training/figure/skeleton.ts': 1,
  'server/auth/sealed.ts': 1,
  'server/diary/diary.ts': 1,
  'server/platform/orm-types.ts': 2,
  'server/platform/owner.ts': 3,
  'standalone/main.tsx': 1,
  'standalone/rescue.ts': 1,
  'standalone/router.ts': 3,
  'standalone/wasm-sqlite.ts': 1,
  'standalone/worker.ts': 1,
}
