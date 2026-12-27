import { act, fireEvent, render, screen } from '@testing-library/react'
import { type Me, setActivePerson } from './person.ts'
import { type DraftOptions, useDraft } from './use-draft.ts'

type Row = { sets: string; notes: string }

/** Two fields of one row. Each save waits for `answer` (or is answered at once: answers); `sent` are the rows saved. */
function setup(options: DraftOptions<Row> = {}) {
  const sent: Row[] = []
  const waiting: ((ok: boolean) => void)[] = []
  const save = (row: Row) => {
    sent.push(row)
    return new Promise<boolean>((resolve) => waiting.push(resolve))
  }
  function Fields(props: { saved: Row }) {
    const { field } = useDraft(props.saved, save, options)
    return (
      <>
        <input aria-label="Sets" {...field('sets')} />
        <input aria-label="Notes" {...field('notes')} />
      </>
    )
  }
  const page = render(<Fields saved={{ sets: '3', notes: '' }} />)
  return {
    sent,
    field: (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name }),
    /** The oldest save not answered yet is. */
    answer: (ok: boolean) => act(async () => waiting.shift()!(ok)),
    savedIs: (saved: Row) => page.rerender(<Fields saved={saved} />),
    unmount: page.unmount,
  }
}

function type(field: HTMLInputElement, text: string) {
  act(() => field.focus())
  fireEvent.change(field, { target: { value: text } })
}
const leave = (field: HTMLInputElement) => act(() => field.blur())

/** The app put in the background. */
function hide() {
  const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  state.mockRestore()
}

test('an untouched field follows what is saved, and a tap into it and out saves nothing', () => {
  const { sent, field, savedIs } = setup()
  savedIs({ sets: '5', notes: '' })
  expect(field('Sets')).toHaveValue('5')
  act(() => field('Sets').focus())
  leave(field('Sets'))
  expect(sent).toEqual([])
})

test('typed text stays over what is read meanwhile, and is saved when the field is left, once', () => {
  const { sent, field, savedIs } = setup()
  type(field('Notes'), 'Slow')
  savedIs({ sets: '5', notes: 'Fast' })
  expect(field('Notes')).toHaveValue('Slow')
  leave(field('Notes'))
  expect(sent).toEqual([{ sets: '5', notes: 'Slow' }])
  act(() => field('Notes').focus())
  leave(field('Notes'))
  expect(sent).toHaveLength(1)
})

test('text typed back to what is saved saves nothing, and the field follows again', () => {
  const { sent, field, savedIs } = setup()
  type(field('Sets'), '4')
  type(field('Sets'), '3')
  leave(field('Sets'))
  savedIs({ sets: '5', notes: '' })
  expect(field('Sets')).toHaveValue('5')
  expect(sent).toEqual([])
})

test('a value sent shows until what is saved has it; what is saved later shows then', async () => {
  const { field, savedIs, answer } = setup()
  type(field('Sets'), '4')
  leave(field('Sets'))
  await answer(true)
  expect(field('Sets')).toHaveValue('4') // (the list is not read again yet)
  savedIs({ sets: '4', notes: '' })
  savedIs({ sets: '3', notes: '' }) // changed back elsewhere
  expect(field('Sets')).toHaveValue('3')
})

test('a value sent stays while an older answer is read on its way', async () => {
  const { field, savedIs, answer } = setup()
  type(field('Sets'), '4')
  leave(field('Sets'))
  savedIs({ sets: '2', notes: '' }) // read before the change
  await answer(true)
  expect(field('Sets')).toHaveValue('4')
  savedIs({ sets: '4', notes: '' })
  expect(field('Sets')).toHaveValue('4')
})

test('what the page itself changes while the value it shows as saved is on its way shows, and is not sent over', async () => {
  const { sent, field, savedIs, answer } = setup()
  type(field('Sets'), '4')
  leave(field('Sets'))
  savedIs({ sets: '4', notes: '' }) // the page shows it at once,
  savedIs({ sets: '', notes: '' }) // and empties it, as another exercise in a plan entry's place does
  await answer(true)
  expect(field('Sets')).toHaveValue('')
  type(field('Notes'), 'Slow')
  leave(field('Notes'))
  expect(sent[1]).toEqual({ sets: '', notes: 'Slow' })
})

test('changed back at once: the first change, read before the second is answered, does not show again', async () => {
  const { field, savedIs, answer } = setup()
  type(field('Sets'), '4')
  leave(field('Sets'))
  await answer(true)
  type(field('Sets'), '3')
  leave(field('Sets'))
  savedIs({ sets: '4', notes: '' })
  expect(field('Sets')).toHaveValue('3')
  await answer(true)
  savedIs({ sets: '3', notes: '' })
  expect(field('Sets')).toHaveValue('3')
})

test('a refused value goes back to what is saved', async () => {
  const { field, answer } = setup()
  type(field('Sets'), '99')
  leave(field('Sets'))
  await answer(false)
  expect(field('Sets')).toHaveValue('3')
})

test('typed again before the answer: a refusal leaves the new text', async () => {
  const { field, answer } = setup()
  type(field('Sets'), '99')
  leave(field('Sets'))
  type(field('Sets'), '4')
  await answer(false)
  expect(field('Sets')).toHaveValue('4')
})

test('refused after one that went through: it goes back to that one, not to the older one still shown as saved', async () => {
  const { field, answer } = setup()
  type(field('Sets'), '4')
  leave(field('Sets'))
  await answer(true)
  type(field('Sets'), '99')
  leave(field('Sets'))
  await answer(false)
  expect(field('Sets')).toHaveValue('4')
})

test('two fields left one after the other: the second save waits for the first and has its value', async () => {
  const { sent, field, answer } = setup()
  type(field('Sets'), '4')
  leave(field('Sets'))
  type(field('Notes'), 'Slow')
  leave(field('Notes'))
  expect(sent).toEqual([{ sets: '4', notes: '' }])
  await answer(true)
  expect(sent[1]).toEqual({ sets: '4', notes: 'Slow' })
})

test('the first of two refused: the second is saved without its value', async () => {
  const { sent, field, answer } = setup()
  type(field('Sets'), '99')
  leave(field('Sets'))
  type(field('Notes'), 'Slow')
  leave(field('Notes'))
  await answer(false)
  expect(sent[1]).toEqual({ sets: '3', notes: 'Slow' })
})

test('what is typed is saved when the page goes, is closed or goes to the background without the field being left', () => {
  const back = setup()
  type(back.field('Notes'), 'Slow')
  back.unmount()
  expect(back.sent).toEqual([{ sets: '3', notes: 'Slow' }])

  const closed = setup()
  type(closed.field('Notes'), 'Slow')
  act(() => void window.dispatchEvent(new Event('pagehide')))
  expect(closed.sent).toEqual([{ sets: '3', notes: 'Slow' }])
  closed.unmount()
  expect(closed.sent).toHaveLength(1)

  const hidden = setup()
  type(hidden.field('Notes'), 'Slow')
  hide()
  expect(hidden.sent).toEqual([{ sets: '3', notes: 'Slow' }])
})

test('what one person typed is not saved once someone else uses the app', () => {
  const { sent, field, unmount } = setup()
  type(field('Notes'), 'Slow')
  setActivePerson({ id: 'ben', username: 'ben' } as Me) // (test-setup.ts makes it nobody again)
  unmount()
  expect(sent).toEqual([])
})

test('closed with a save on its way: what is typed since is sent at once, not after an answer that may never come', () => {
  const { sent, field } = setup()
  type(field('Sets'), '4')
  leave(field('Sets'))
  type(field('Notes'), 'Slow')
  act(() => void window.dispatchEvent(new Event('pagehide')))
  expect(sent[1]).toEqual({ sets: '4', notes: 'Slow' })
})

test('text that can not be saved stays in its field, and is saved once it can be', () => {
  const { sent, field } = setup({ valid: ({ sets }) => /^\d*$/.test(sets) })
  type(field('Sets'), '3x')
  leave(field('Sets'))
  expect(field('Sets')).toHaveValue('3x')
  expect(sent).toEqual([])
  type(field('Sets'), '4')
  leave(field('Sets'))
  expect(sent).toEqual([{ sets: '4', notes: '' }])
})

test('a row is tidied before it is compared and saved, and shows so', () => {
  const { sent, field } = setup({ tidy: (row) => ({ ...row, notes: row.notes.trim() }) })
  type(field('Notes'), '  ')
  leave(field('Notes'))
  expect(field('Notes')).toHaveValue('')
  expect(sent).toEqual([])
  type(field('Notes'), ' Slow ')
  leave(field('Notes'))
  expect(field('Notes')).toHaveValue('Slow')
  expect(sent).toEqual([{ sets: '3', notes: 'Slow' }])
})
