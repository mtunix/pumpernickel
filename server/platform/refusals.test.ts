// What each kind of constraint says, on both databases: input-guards.test.ts. Here what no request brings about.
import { CheckConstraintViolationException } from '@mikro-orm/core'
import { testApp } from '../testing/test-databases.ts'
import { refusalText } from './refusals.ts'

test('a CHECK without a name of ours (a file from before they had names) still says no more than that a value is wrong', async () => {
  const { orm } = await testApp()
  const failed = new CheckConstraintViolationException(new Error("CHECK constraint failed: sex IN ('male', 'female')"))
  expect(refusalText(failed, orm.getMetadata())).toBe('A value is not allowed.')
})
