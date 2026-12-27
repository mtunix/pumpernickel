import { act, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { ConfirmDialog } from './ConfirmDialog.tsx'

test('a double tap on the yes counts once; opened again, it counts again', async () => {
  const onConfirm = vi.fn()
  render(
    <ConfirmDialog title="Delete plan?" text="It is gone then." confirm="Delete" onConfirm={onConfirm}>
      <button>Delete plan</button>
    </ConfirmDialog>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Delete plan' }))
  const yes = screen.getByRole('button', { name: 'Delete' })
  act(() => {
    yes.click()
    yes.click() // (before it is gone: in a browser it fades out)
  })
  expect(onConfirm).toHaveBeenCalledTimes(1)

  await userEvent.click(screen.getByRole('button', { name: 'Delete plan' }))
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  expect(onConfirm).toHaveBeenCalledTimes(2)
})
