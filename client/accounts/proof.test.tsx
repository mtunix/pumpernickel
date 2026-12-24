// What the app asks when the server wants to be sure it is the person (proof.tsx): the rule once, for every card that
// adds a way in or makes a link. (Each card's own test: that it sends and shows it.)
import { act, renderHook } from '@testing-library/react'
import { type Me, resetAccount, signedIn } from './account.ts'
import { useProof } from './proof.tsx'
import { HttpError } from '../offline/http.ts'
import { resetQueue } from '../offline/queue.ts'

const reauth = new HttpError('Sign in again first.', 403, 'reauth')
const wrongPassword = new HttpError('The current password is wrong.', 403)

beforeEach(async () => {
  resetAccount()
  await resetQueue()
  localStorage.clear()
})

/** useProof for Ann, signed in; handled: what it says of a refusal. */
async function proofOf(hasPassword: boolean, options?: Parameters<typeof useProof>[0]) {
  const ann: Me = { id: 'ann', username: 'ann', displayName: 'Ann', role: 'admin', auth: 'accounts', methods: ['password'], hasPassword, hasPin: false }
  await signedIn(ann)
  const { result } = renderHook(() => useProof(options))
  const handled = (error: Error) => {
    let was: boolean | undefined
    act(() => void (was = result.current.handled(error)))
    return was
  }
  return { proof: () => result.current, handled }
}

test('with a password: not asked before the server refuses without one; a wrong one stays an error; forgotten once it went through', async () => {
  const { proof, handled } = await proofOf(true)
  expect(proof()).toMatchObject({ asked: undefined, password: undefined })
  expect(handled(wrongPassword)).toBe(true) // (none was sent: asked, no error)
  expect(proof().asked).toBe('password')
  expect(handled(wrongPassword)).toBe(true) // (still none typed)
  act(() => proof().setPassword('not her password'))
  expect(proof().password).toBe('not her password')
  expect(handled(wrongPassword)).toBe(false)
  expect(proof().asked).toBe('password')
  act(() => proof().done())
  expect(proof()).toMatchObject({ asked: undefined, password: undefined })
})

test('reauth: signing in again is asked, never a password; nothing once signed in again', async () => {
  const { proof, handled } = await proofOf(false)
  expect(handled(reauth)).toBe(true)
  expect(proof()).toMatchObject({ asked: 'signin', password: undefined })
  act(() => proof().done())
  expect(proof().asked).toBeUndefined()
})

test('no question of proof: any other refusal, and a 403 for someone without a password, are errors', async () => {
  const { proof, handled } = await proofOf(false)
  for (const error of [wrongPassword, new HttpError('You have 20 passkeys.', 409, 'too-many'), new Error('No connection')]) expect(handled(error)).toBe(false)
  expect(proof().asked).toBeUndefined()
})

test('ownPassword (the form asks the current one itself): a wrong one is an error at once; signing in again is asked', async () => {
  const { proof, handled } = await proofOf(true, { ownPassword: true })
  expect(handled(wrongPassword)).toBe(false)
  expect(proof().asked).toBeUndefined()
  expect(handled(reauth)).toBe(true)
  expect(proof().asked).toBe('signin')
})
