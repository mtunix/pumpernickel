// One request at a time, and what belongs to it (turns.ts).
import { ContextStandIn, Turns } from './turns.ts'

const moment = () => new Promise((resolve) => setTimeout(resolve, 1))

test('one piece of work after the other, in the order they came, also after one that fails', async () => {
  const turns = new Turns()
  const said: string[] = []
  const work = (name: string) => async () => {
    said.push(`${name} begins`)
    await moment()
    if (name === 'b') throw new Error('b fails')
    said.push(`${name} ends`)
    return name
  }
  const results = await Promise.allSettled(['a', 'b', 'c'].map((name) => turns.run(work(name))))
  expect(said).toEqual(['a begins', 'a ends', 'b begins', 'c begins', 'c ends'])
  expect(results.map((result) => (result.status === 'fulfilled' ? result.value : (result.reason as Error).message))).toEqual(['a', 'b fails', 'c'])
})

test('a value is there until what it was set for is done, then the one before it again', async () => {
  const context = new ContextStandIn<string>()
  const seen: (string | undefined)[] = []
  await context.run('outer', async () => {
    await moment()
    seen.push(context.getStore())
    await context.run('inner', async () => {
      await moment()
      seen.push(context.getStore())
    })
    seen.push(context.getStore())
    expect(() =>
      context.run('refused', () => {
        throw new Error('no')
      }),
    ).toThrow('no')
    seen.push(context.getStore())
  })
  expect(seen).toEqual(['outer', 'inner', 'outer', 'outer'])
  expect(context.getStore()).toBeUndefined()
})

test('a query that is only thenable is handed on, not run', () => {
  const then = vi.fn()
  new ContextStandIn<number>().run(1, () => ({ then }))
  expect(then).not.toHaveBeenCalled()
})

test('while one waits for the network the others have their turns, and it goes on with its own value', async () => {
  const turns = new Turns()
  const context = new ContextStandIn<string>()
  const said: string[] = []
  let answer!: (text: string) => void
  const network = new Promise<string>((resolve) => (answer = resolve))
  const asking = turns.run(() =>
    context.run('asking', async () => {
      const text = await turns.outside(() => network)
      said.push(`${context.getStore()} got ${text}`)
      await moment()
      said.push(`${context.getStore()} done`)
    }),
  )
  await turns.run(() => context.run('logging', async () => void said.push(`${context.getStore()} meanwhile`)))
  answer('an answer')
  const next = turns.run(async () => void said.push(`next: ${context.getStore()}`))
  await Promise.all([asking, next])
  expect(said.slice(0, 1)).toEqual(['logging meanwhile'])
  expect(said.indexOf('asking done') - said.indexOf('asking got an answer')).toBe(1) // nobody in between
  expect(said).toContain('next: undefined')
})

test('a wait that fails has its turn back before the error is answered', async () => {
  const turns = new Turns()
  const context = new ContextStandIn<string>()
  const seen = await turns.run(() =>
    context.run('asking', () => turns.outside(() => Promise.reject(new Error('offline'))).catch((error: Error) => `${context.getStore()}: ${error.message}`)),
  )
  expect(seen).toBe('asking: offline')
})
