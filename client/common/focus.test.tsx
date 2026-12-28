import { useRef, useState } from 'react'
import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useFocusWhenRowGoes } from './focus.ts'

/** Rows with a Delete each, over an Add; a refused one stays. */
function Rows({ ids, refused = [] }: { ids: number[]; refused?: number[] }) {
  const [left, setLeft] = useState(ids)
  const list = useRef<HTMLUListElement>(null)
  const add = useRef<HTMLButtonElement>(null)
  const goes = useFocusWhenRowGoes(list, () => add.current)
  async function remove(id: number) {
    goes(id)
    await Promise.resolve() // (the server's answer)
    if (!refused.includes(id)) setLeft((left) => left.filter((other) => other !== id))
  }
  return (
    <>
      <ul ref={list}>
        {left.map((id) => (
          <li key={id}>
            <button data-goes={id} onClick={() => void remove(id)}>
              Delete {id}
            </button>
          </li>
        ))}
      </ul>
      <button ref={add}>Add</button>
    </>
  )
}

const remove = (id: number) => userEvent.click(screen.getByRole('button', { name: `Delete ${id}` }))
const focused = () => document.activeElement?.textContent

test('a row gone, the focus is on the one in its place, after the last on the one before, and with none left on what is given', async () => {
  render(<Rows ids={[1, 2, 3]} />)
  await remove(2)
  await vi.waitFor(() => expect(focused()).toBe('Delete 3')) // (the row goes a moment after the click)
  await remove(3)
  await vi.waitFor(() => expect(focused()).toBe('Delete 1'))
  await remove(1)
  await vi.waitFor(() => expect(focused()).toBe('Add'))
})

test('a row that stays keeps the focus', async () => {
  render(<Rows ids={[1, 2]} refused={[1]} />)
  await remove(1)
  expect(focused()).toBe('Delete 1')
})
