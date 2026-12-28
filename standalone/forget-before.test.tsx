// What a device keeps of the data from before a restore goes, whichever page shows the new data first; nothing else does.
import 'fake-indexeddb/auto'
import type { Me } from '../client/common/person.ts'
import { hadDataBefore } from '../client/common/data-before.ts'
import { databaseName, put } from '../client/offline/idb.ts'
import { showDataOf } from '../client/offline/person-data.ts'
import { forgetBefore } from './forget-before.ts'

const id = (n: number) => `${n}0000000-0000-4000-8000-000000000000`
const me = (n: number): Me => ({
  id: id(n),
  username: 'admin',
  displayName: 'Admin',
  role: 'admin',
  auth: 'none',
  methods: [],
  hasPassword: false,
  hasPin: false,
})
const databases = async () => (await indexedDB.databases()).map(({ name }) => name)

test('the changes that waited and the settings of the person before go, by their id alone', async () => {
  // (Of another site at the same address, or another copy of this app: none of ours to delete.)
  await showDataOf(me(3))
  await put('queue', { url: '/api/groups' })
  localStorage.setItem(`person:${id(3)}:units`, 'imperial')

  await showDataOf(me(1))
  await put('queue', { url: '/api/groups' })
  localStorage.setItem(`person:${id(1)}:units`, 'imperial')
  expect(hadDataBefore()).toBe(false)
  forgetBefore() // (the next start: the last page showed 1)
  await showDataOf(me(2))
  await vi.waitFor(async () => expect(await databases()).not.toContain(databaseName(id(1))))
  await vi.waitFor(() => expect(localStorage.getItem('people-before')).toBeNull())
  expect(hadDataBefore()).toBe(true)
  expect(localStorage.getItem(`person:${id(1)}:units`)).toBeNull()
  expect(localStorage.getItem(`person:${id(3)}:units`)).toBe('imperial')
  expect(await databases()).toContain(databaseName(id(3)))

  // One a page noted and was closed before it could
  localStorage.setItem('people-before', id(3))
  await showDataOf(me(4))
  await vi.waitFor(async () => expect(await databases()).not.toContain(databaseName(id(3))))
  expect(await databases()).not.toContain(databaseName(id(2)))
})
