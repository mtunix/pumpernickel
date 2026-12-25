// The anatomical figure doing an exercise, for its info (exercises/ExerciseInfo.tsx): played, paused, turned by dragging,
// its muscles named when tapped. Nothing at all in a browser that can't draw it: the text beside it says how it is done.
import { type PointerEvent, useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { languageOf } from '../../../shared/locale.ts'
import { Button } from '@/components/ui/button'
import { useDarkMode } from '../../common/theme.ts'
import { useLocale, useT } from '../../i18n/index.ts'
import { type MuscleName, muscleName } from './muscle-names.ts'
import { type Stage, stages } from './stage.ts'

/** Whether the person asked their device for less motion: then the figure stands until Play. */
const lessMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function Figure({ libraryId, name }: { libraryId: string; name: string }) {
  const t = useT().exercises.info.figure
  const language = languageOf(useLocale())
  const dark = useDarkMode()
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage>(null)
  const drag = useRef<{ x: number; from: number; moved: boolean }>(null)
  const [state, setState] = useState<'loading' | 'shown' | 'ready' | 'none'>(stages.supported() ? 'loading' : 'none')
  const [playing, setPlaying] = useState(() => !lessMotion())
  const [muscle, setMuscle] = useState<MuscleName>()

  useEffect(() => {
    if (!canvas.current) return
    try {
      stage.current = stages.start(canvas.current, {
        id: libraryId,
        dark,
        playing,
        onShown: () => setState('shown'),
        onReady: () => setState('ready'),
        onFailed: () => setState('none'),
      })
    } catch {
      setState('none') // (a graphics chip that can't run the shaders)
    }
    return () => {
      stage.current?.stop()
      stage.current = null
    }
  }, [libraryId])
  useEffect(() => stage.current?.dark(dark), [dark])
  useEffect(() => stage.current?.play(playing), [playing])

  if (state === 'none') return null

  function down(event: PointerEvent<HTMLCanvasElement>) {
    drag.current = { x: event.clientX, from: event.clientX, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent) {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.abs(event.clientX - d.from) < 6) return
    d.moved = true
    stage.current?.turn(event.clientX - d.x)
    d.x = event.clientX
  }
  function up(event: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current
    drag.current = null
    if (!d || d.moved) return
    const box = event.currentTarget.getBoundingClientRect()
    setMuscle(stage.current?.pick(event.clientX - box.left, event.clientY - box.top))
  }

  return (
    <figure className="flex shrink-0 flex-col gap-2">
      <div className="relative overflow-hidden rounded-lg bg-muted">
        <canvas
          ref={canvas}
          role="img"
          aria-label={t.label(name)}
          aria-busy={state !== 'ready'}
          tabIndex={0}
          className={`block aspect-[5/4] max-h-[42dvh] w-full cursor-grab touch-pan-y transition-opacity duration-300 active:cursor-grabbing ${state === 'loading' ? 'opacity-0' : ''}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => (drag.current = null)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') stage.current?.turn(-30)
            if (event.key === 'ArrowRight') stage.current?.turn(30)
          }}
        />
        <Button
          variant="secondary"
          size="icon"
          className="absolute right-2 bottom-2"
          aria-label={playing ? t.pause : t.play}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause /> : <Play />}
        </Button>
      </div>
      <figcaption aria-live="polite" className="text-sm text-muted-foreground">
        {muscle ? <span className="text-foreground">{muscleName(muscle, language)}</span> : t.hint}
      </figcaption>
    </figure>
  )
}
