// Swapping an exercise for one day on Training: the planned one is skipped and another added as an extra.
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { swapsOf } from './SwapSheet.tsx'
import { TrainingPage } from './TrainingPage.tsx'
import { flush } from '../offline/queue.ts'
import type { Exercise } from './types.ts'
import { startTestApi } from '../testing/test-api.ts'
import { swapsFor } from '../../shared/training/swaps.ts'

vi.mock(import('../../shared/training/swaps.ts'), async (original) => {
  const real = await original()
  return { ...real, swapsFor: vi.fn(real.swapsFor) } // the real one, its calls counted
})

const today = '2026-11-02' // a Monday

/**
 * Military press on Mondays (4 × 8, a barbell), and to swap to: Pike push-ups (nothing needed), Band press (bands), Z
 * press (a barbell), Shoulder thing (not said). Squats are planned too.
 */
async function seed() {
  const api = startTestApi()
  for (const name of ['Shoulders', 'Quads']) await api.post('/api/groups').send({ name }).expect(201)
  const exercises = [
    ['Military press', 1, ['barbell']],
    ['Squats', 2, []],
    ['Pike push-ups', 1, []],
    ['Band press', 1, ['bands']],
    ['Z press', 1, ['barbell']],
    ['Shoulder thing', 1, null],
  ] as const
  for (const [name, group, equipment] of exercises)
    await api
      .post('/api/exercises')
      .send({ name, groupIds: [group], equipment })
      .expect(201)
  for (const exerciseId of [1, 2]) await api.post('/api/plan').send({ weekday: 1, exerciseId, sets: '4', reps: '8', notes: '', optional: false }).expect(201)
  const day = async () => {
    const { entries } = (await api.get(`/api/days/${today}`).expect(200)).body as {
      entries: { name: string; skipped: boolean; extra: boolean; setsDone: number }[]
    }
    return entries.map(({ name, skipped, extra, setsDone }) => [name, ...(skipped ? ['skipped'] : []), ...(extra ? ['extra'] : []), setsDone])
  }
  return { api, day }
}

const planned = [
  ['Military press', 0],
  ['Squats', 0],
]
const row = async (name: string) => within(await screen.findByRole('listitem', { name }))
const openSwap = async (name = 'Military press') => {
  await userEvent.click((await row(name)).getByRole('button', { name: `Swap ${name}` }))
  return within(await screen.findByRole('dialog', { name: `Swap ${name}` }))
}
const offered = (sheet: ReturnType<typeof within>) =>
  within(sheet.getByRole('list', { name: 'Instead' }))
    .getAllByRole('button')
    .map((button) => button.textContent)
const showAll = async (sheet: ReturnType<typeof within>) => {
  while (sheet.queryByRole('button', { name: 'Show more' })) await userEvent.click(sheet.getByRole('button', { name: 'Show more' }))
}

/** Refuses the changes whose url ends as given (400), as a server does. */
function refuse(ending: string) {
  const answered = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    init?.method === 'PUT' && String(url).endsWith(ending) ? Response.json({ error: 'No.' }, { status: 400 }) : answered(url, init),
  )
}

test('the equipment that is missing is unticked, and what still works is offered, the best first', async () => {
  await seed()
  render(<TrainingPage today={today} />)
  const sheet = await openSwap()
  expect(offered(sheet)[0]).toBe('Pike push-upsNo equipment') // a push overhead too, by its name
  await showAll(sheet)
  expect(offered(sheet)).toContain('Z pressBarbell')
  await userEvent.click(sheet.getByRole('checkbox', { name: 'Barbell' }))
  expect(offered(sheet)).not.toContain('Z pressBarbell')
  expect(offered(sheet)).toContain('Band pressBands')
  await showAll(sheet)
  expect(offered(sheet).at(-1)).toBe('Shoulder thingEquipment not said')
})

test('the easier and the harder one of its family come first', () => {
  const pushUps = { id: 1, name: 'Push-ups', groupIds: [1], archived: false, libraryId: 'push-up', equipment: [] } as unknown as Exercise
  const swaps = swapsOf(pushUps, { exercises: [pushUps], groups: [{ id: 1, name: 'Chest' }], have: [], onDay: [1] })
  expect(swaps.slice(0, 2).map(({ libraryId }) => libraryId)).toEqual(['knee-push-up', 'decline-push-up'])
})

test('the choice is worked out once for what is ticked, not with every change of the page', async () => {
  await seed()
  const page = render(<TrainingPage today={today} />)
  const sheet = await openSwap()
  const calls = vi.mocked(swapsFor).mock.calls.length
  page.rerender(<TrainingPage today={today} />)
  expect(vi.mocked(swapsFor)).toHaveBeenCalledTimes(calls)
  await userEvent.click(sheet.getByRole('checkbox', { name: 'Barbell' }))
  expect(vi.mocked(swapsFor)).toHaveBeenCalledTimes(calls + 1)
})

test('what you usually have decides what is ticked and offered; on a holiday what there is there', async () => {
  const { api } = await seed()
  await api.put('/api/settings').send({ equipment: [] }).expect(200)
  const page = render(<TrainingPage today={today} />)
  const home = await openSwap()
  await showAll(home)
  expect(home.getByRole('checkbox', { name: 'Barbell' })).not.toBeChecked()
  expect(home.getByText('Tick what is there, untick what is missing:')).toBeInTheDocument() // unticked already
  expect(offered(home)).not.toContain('Band pressBands')
  page.unmount()

  await api
    .post('/api/holidays')
    .send({ startsOn: today, endsOn: '2026-11-08', equipment: ['bands'] })
    .expect(201)
  render(<TrainingPage today={today} />)
  const away = await openSwap()
  await showAll(away)
  expect(offered(away)).toContain('Band pressBands')
})

test('a pick skips the planned one and brings the other up as an extra; each is undone by itself, and swapped again', async () => {
  const { day } = await seed()
  render(<TrainingPage today={today} />)
  for (const time of ['first', 'again']) {
    const sheet = await openSwap()
    await userEvent.click(sheet.getByRole('button', { name: /^Pike push-ups/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const pikes = await row('Pike push-ups')
    expect(pikes.getByRole('heading', { name: 'Up next' })).toBeInTheDocument()
    expect(pikes.getByText('extra')).toBeInTheDocument()
    expect((await row('Military press')).getByText('skipped')).toBeInTheDocument()
    await waitFor(async () =>
      expect(await day(), time).toEqual([
        ['Military press', 'skipped', 0],
        ['Squats', 0],
        ['Pike push-ups', 'extra', 0],
      ]),
    )

    await userEvent.click((await row('Military press')).getByRole('button', { name: 'Undo skip' }))
    await userEvent.click((await row('Pike push-ups')).getByRole('button', { name: 'Remove extra' }))
    await waitFor(async () => expect(await day(), time).toEqual(planned))
    await waitFor(() => expect(screen.queryByRole('listitem', { name: 'Pike push-ups' })).not.toBeInTheDocument())
  }
})

test('the focus stays with what was tapped: closed, the sheet gives it back; a pick, Undo skip and Remove extra pass it on', async () => {
  const { day } = await seed()
  render(<TrainingPage today={today} />)
  await openSwap()
  await userEvent.keyboard('{Escape}')
  await waitFor(async () => expect((await row('Military press')).getByRole('button', { name: 'Swap Military press' })).toHaveFocus())

  await userEvent.click((await openSwap()).getByRole('button', { name: /^Pike push-ups/ }))
  await waitFor(async () => expect((await row('Pike push-ups')).getByRole('button', { name: 'Log set 1' })).toHaveFocus())
  await userEvent.click((await row('Military press')).getByRole('button', { name: 'Undo skip' }))
  expect((await row('Military press')).getByRole('button', { name: /^Military press/ })).toHaveFocus() // its line, under Later today
  await userEvent.click((await row('Pike push-ups')).getByRole('button', { name: 'Remove extra' }))
  await waitFor(() => expect(screen.queryByRole('listitem', { name: 'Pike push-ups' })).not.toBeInTheDocument())
  expect((await row('Military press')).getByRole('button', { name: 'Log set 1' })).toHaveFocus()
  expect(await day()).toEqual(planned)
})

test('two swapped one after the other are both kept, and what is on the day is not offered again', async () => {
  const { day } = await seed()
  render(<TrainingPage today={today} />)
  await userEvent.click((await openSwap()).getByRole('button', { name: /^Pike push-ups/ }))
  await userEvent.click((await row('Squats')).getByRole('button', { name: /^Squats/ }))
  await userEvent.click((await openSwap('Squats')).getByRole('button', { name: /^Bodyweight squat/ }))
  await waitFor(async () =>
    expect(await day()).toEqual([
      ['Military press', 'skipped', 0],
      ['Squats', 'skipped', 0],
      ['Bodyweight squat', 'extra', 0],
      ['Pike push-ups', 'extra', 0],
    ]),
  )
  await userEvent.click((await row('Military press')).getByRole('button', { name: 'Undo skip' }))
  await userEvent.click((await row('Military press')).getByRole('button', { name: /^Military press/ }))
  const again = await openSwap()
  await showAll(again)
  expect(offered(again)).not.toContain('Pike push-upsNo equipment')
})

test('with sets logged already they stay: the sheet says so, the skipped line shows them', async () => {
  const { api, day } = await seed()
  await api.put(`/api/days/${today}/exercises/1`).send({ setsDone: 2 }).expect(204)
  render(<TrainingPage today={today} />)
  const sheet = await openSwap()
  expect(sheet.getByText(/Its 2 logged sets stay\./)).toBeInTheDocument()
  await userEvent.click(sheet.getByRole('button', { name: /^Pike push-ups/ }))
  expect((await row('Military press')).getByText('2 sets')).toBeInTheDocument()
  await waitFor(async () => expect((await day())[0]).toEqual(['Military press', 'skipped', 2]))
  expect(await screen.findByRole('row', { name: /^Shoulders 2 / })).toBeInTheDocument() // the week counts them
})

test('one of the library is added to yours first; without a connection it says why, and nothing is swapped', async () => {
  const { api, day } = await seed()
  await api.delete('/api/exercises/3').set('X-Pumpernickel', '1').expect(204)
  render(<TrainingPage today={today} />)
  const sheet = await openSwap()
  const online = globalThis.fetch
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
  await userEvent.click(sheet.getByRole('button', { name: /^Pike push-up/ }))
  expect(await sheet.findByRole('alert')).toHaveTextContent(/connection/)
  vi.stubGlobal('fetch', online)
  expect(await day()).toEqual(planned)

  await userEvent.click(sheet.getByRole('button', { name: /^Pike push-up/ }))
  expect((await row('Pike push-up')).getByRole('heading', { name: 'Up next' })).toBeInTheDocument()
  await waitFor(async () =>
    expect(await day()).toEqual([
      ['Military press', 'skipped', 0],
      ['Squats', 0],
      ['Pike push-up', 'extra', 0],
    ]),
  )
  expect((await api.get('/api/exercises')).body.at(-1)).toMatchObject({ name: 'Pike push-up', libraryId: 'pike-push-up', equipment: [] })
})

test('offline one of yours is swapped at once, and both changes are sent with the next connection', async () => {
  const { day } = await seed()
  render(<TrainingPage today={today} />)
  const sheet = await openSwap()
  const online = globalThis.fetch
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('Failed to fetch')))
  await userEvent.click(sheet.getByRole('button', { name: /^Pike push-ups/ }))
  expect((await row('Pike push-ups')).getByText('extra')).toBeInTheDocument()
  expect((await row('Military press')).getByText('skipped')).toBeInTheDocument()
  vi.stubGlobal('fetch', online)
  await flush()
  await waitFor(async () =>
    expect(await day()).toEqual([
      ['Military press', 'skipped', 0],
      ['Squats', 0],
      ['Pike push-ups', 'extra', 0],
    ]),
  )
})

test.each([
  ['the extra', '/exercises/3'],
  ['the skip', '/exercises/1/skip'],
])('both or neither: with %s refused the day is as it was', async (_what, ending) => {
  const { day } = await seed()
  render(<TrainingPage today={today} />)
  const sheet = await openSwap()
  refuse(ending)
  await userEvent.click(sheet.getByRole('button', { name: /^Pike push-ups/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Showing what is saved.')
  await waitFor(() => expect(screen.queryByRole('listitem', { name: 'Pike push-ups' })).not.toBeInTheDocument())
  expect((await row('Military press')).queryByText('skipped')).not.toBeInTheDocument()
  expect(await day()).toEqual(planned)
})

test('an extra and a done exercise have no Swap', async () => {
  const { api } = await seed()
  await api.put(`/api/days/${today}/exercises/1`).send({ setsDone: 4 }).expect(204)
  await api.put(`/api/days/${today}/exercises/2/skip`).set('X-Pumpernickel', '1').expect(204)
  await api.put(`/api/days/${today}/exercises/3`).send({ setsDone: 0 }).expect(204)
  render(<TrainingPage today={today} />)
  expect((await row('Pike push-ups')).getByRole('button', { name: 'Remove extra' })).toBeInTheDocument()
  await userEvent.click((await row('Military press')).getByRole('button', { name: /^Military press/ }))
  expect((await row('Military press')).getByRole('button', { name: 'Undo set 4' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Swap/ })).not.toBeInTheDocument()
})
