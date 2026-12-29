// More → Exercises in tests: its rows are folded, so a test opens the exercise it changes.
import { screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'

/** Opens an exercise's settings and gives its row, once it is listed. */
export async function openExercise(name: string) {
  const row = await screen.findByRole('group', { name })
  await userEvent.click(within(row).getByRole('button', { name, expanded: false }))
  return row
}
