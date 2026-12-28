// The app without a server after a restore (account.ts personReplaced): its data are someone else's to the page now.
import { json, send, setTransport } from '../offline/http.ts'
import { getAll, put } from '../offline/idb.ts'
import type { Me } from '../common/person.ts'
import { getAccount, personReplaced, resetAccount, startAccount } from './account.ts'

const me = (id: string): Me => ({ id, username: 'admin', displayName: 'Admin', role: 'admin', auth: 'none', methods: [], hasPassword: false, hasPin: false })

test('shows the person of the restored data, and nothing that waited or was on its way before reaches them', async () => {
  let now = 'before'
  const saved: string[] = []
  setTransport(async (url, init) => {
    const { 'X-Pumpernickel-Person': person } = init.headers as Record<string, string>
    if (person && person !== now) return Response.json({ error: 'Someone else.' }, { status: 401 })
    if (init.method !== 'GET') saved.push(`${url} by ${person}`)
    return Response.json(url === '/api/me' ? me(now) : [])
  })
  onTestFinished(() => {
    setTransport((url, init) => fetch(url, init))
    resetAccount()
  })
  await startAccount()
  await put('data', { key: 'foods', foods: ['of before'] })
  now = 'after'
  await expect(send('POST', '/api/groups', { name: 'Late' }).then(json)).rejects.toThrow('Someone else.')
  await personReplaced()

  expect(getAccount()).toMatchObject({ status: 'signedIn', me: { id: 'after' } })
  expect(await getAll('data')).toEqual([])
  await send('POST', '/api/groups', { name: 'New' })
  expect(saved).toEqual(['/api/groups by after'])
})
