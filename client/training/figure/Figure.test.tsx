// The figure in an exercise's info: what the person can do with it, over a stand-in for the stage (jsdom draws nothing).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { howTo as english } from '../../../shared/training/library/how-to.en.ts'
import { setLanguage } from '../../i18n/index.ts'
import { startTestApi } from '../../testing/test-api.ts'
import { ExerciseInfo } from '../exercises/ExerciseInfo.tsx'
import { type Stage, type StageOptions, stages } from './stage.ts'

/** A browser that can draw: what the stage was started with and told. */
function fakeStage() {
  const stage = { play: vi.fn(), dark: vi.fn(), turn: vi.fn(), pick: vi.fn<Stage['pick']>(() => 'Gluteus maximus'), stop: vi.fn() } satisfies Stage
  const started: StageOptions[] = []
  vi.spyOn(stages, 'supported').mockReturnValue(true)
  vi.spyOn(HTMLElement.prototype, 'setPointerCapture').mockImplementation(() => {}) // (jsdom knows no pointer of the tests')
  vi.spyOn(stages, 'start').mockImplementation((_canvas, options) => {
    started.push(options)
    return stage
  })
  return { stage, started }
}

function lessMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }))
}

async function openInfo() {
  startTestApi()
  const page = render(<ExerciseInfo open onOpenChange={() => {}} libraryId="back-squat" have={[]} onAdded={() => {}} />)
  const info = await screen.findByRole('dialog', { name: 'Back squat' })
  return { ...page, info }
}

afterEach(() => vi.unstubAllGlobals())

test("the info plays the exercise's figure, which can be paused and played again", async () => {
  const { stage, started } = fakeStage()
  const { info } = await openInfo()
  expect(within(info).getByRole('img', { name: 'Figure doing: Back squat' })).toBeInTheDocument()
  expect(started).toHaveLength(1)
  expect(started[0]).toMatchObject({ id: 'back-squat', playing: true })

  await userEvent.click(within(info).getByRole('button', { name: 'Pause' }))
  expect(stage.play).toHaveBeenLastCalledWith(false)
  await userEvent.click(within(info).getByRole('button', { name: 'Play' }))
  expect(stage.play).toHaveBeenLastCalledWith(true)
})

test('it stands still at first for a person who asked for less motion', async () => {
  lessMotion()
  const { started } = fakeStage()
  const { info } = await openInfo()
  expect(started[0].playing).toBe(false)
  expect(within(info).getByRole('button', { name: 'Play' })).toBeInTheDocument()
})

test("a tap names the muscle, in the app's language; a drag and the arrow keys turn the figure", async () => {
  const { stage } = fakeStage()
  const { info } = await openInfo()
  const canvas = within(info).getByRole('img', { name: 'Figure doing: Back squat' })
  fireEvent.pointerDown(canvas, { clientX: 50, clientY: 60 })
  fireEvent.pointerUp(canvas, { clientX: 51, clientY: 60 })
  expect(within(info).getByText('Gluteus maximus')).toBeInTheDocument()
  act(() => setLanguage('de-DE'))
  expect(await within(info).findByText('Großer Gesäßmuskel')).toBeInTheDocument()

  stage.pick.mockClear()
  fireEvent.pointerDown(canvas, { clientX: 50, clientY: 60 })
  fireEvent.pointerMove(canvas, { clientX: 90, clientY: 60 })
  fireEvent.pointerUp(canvas, { clientX: 90, clientY: 60 })
  expect(stage.turn).toHaveBeenLastCalledWith(40)
  expect(stage.pick).not.toHaveBeenCalled()

  stage.turn.mockClear()
  fireEvent.keyDown(canvas, { key: 'ArrowRight' })
  expect(stage.turn).toHaveBeenCalledOnce()
})

test("when it can't be drawn after all, only the text stays", async () => {
  const { started } = fakeStage()
  const { info } = await openInfo()
  act(() => started[0].onFailed())
  expect(within(info).queryByRole('img', { name: 'Figure doing: Back squat' })).not.toBeInTheDocument()
  expect(within(info).queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument()
  expect(await within(info).findByText(english['back-squat'])).toBeInTheDocument()
})

test('closed, it frees the graphics chip and its workers', async () => {
  const { stage } = fakeStage()
  const { unmount } = await openInfo()
  unmount()
  await waitFor(() => expect(stage.stop).toHaveBeenCalledOnce())
})
