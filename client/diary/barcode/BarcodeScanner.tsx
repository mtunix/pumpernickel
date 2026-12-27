import { useEffect, useRef, useState } from 'react'
import { CircleAlert, Flashlight, FlashlightOff, LoaderCircle, PackagePlus, RotateCw, ScanBarcode } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import type { AddSheetActions } from '../AddFoodSheet.tsx'
import { codeOf, createDetector, lookupBarcode, twiceInARow, type Detector } from './barcode.ts'
import { getT, useT } from '../../i18n/index.ts'

const scanEvery = 150 // ms between two reads of the video

/** A message for the ways getUserMedia fails. */
function cameraProblem(error: unknown) {
  const name = (error as { name?: string })?.name
  const t = getT().barcode
  if (name === 'NotAllowedError' || name === 'SecurityError') return t.cameraDenied
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return t.noCamera
  if (name === 'NotReadableError') return t.cameraBusy
  if (name === 'NoMediaDevices') return t.needsHttps
  return t.couldNotStart
}

/**
 * The rear camera, read every 150 ms until the same EAN/UPC code is seen twice in a row; then onCode and wait until
 * `paused` goes back to false. Mounted only while the scanner is open: unmounting stops the camera.
 */
function CameraView(props: { onCode: (code: string) => void; paused: boolean; onProblem: (message: string) => void }) {
  const t = useT().barcode
  const video = useRef<HTMLVideoElement>(null)
  const track = useRef<MediaStreamTrack>(undefined)
  const [torch, setTorch] = useState<boolean>() // undefined = the camera has no torch
  const latest = useRef(props)
  latest.current = props
  const confirmer = useRef(twiceInARow())
  const holding = useRef(false) // a code was sent; wait for the next round

  useEffect(() => {
    if (!props.paused) {
      holding.current = false
      confirmer.current.reset()
    }
  }, [props.paused])

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout>

    async function read(detector: Detector) {
      const element = video.current
      if (stopped || !element) return
      if (!holding.current && !latest.current.paused && element.readyState >= 2) {
        const found = (await detector.detect(element).catch(() => [])).map(codeOf).find(Boolean)
        if (found && confirmer.current.read(found) && !stopped) {
          holding.current = true
          latest.current.onCode(found)
        }
      }
      timer = setTimeout(() => read(detector), scanEvery)
    }

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no camera API'), { name: 'NoMediaDevices' })
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
        if (stopped) return stream.getTracks().forEach((t) => t.stop())
        const element = video.current!
        element.srcObject = stream
        await element.play()?.catch(() => {})
        track.current = stream.getVideoTracks()[0]
        const capabilities = (track.current?.getCapabilities?.() ?? {}) as { torch?: boolean }
        if (capabilities.torch) setTorch(false)
        const detector = await createDetector()
        read(detector)
      } catch (error) {
        if (!stopped) latest.current.onProblem(cameraProblem(error))
      }
    }

    start()
    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
      if (video.current) video.current.srcObject = null
    }
  }, [])

  async function toggleTorch() {
    const on = !torch
    try {
      await track.current?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
      setTorch(on)
    } catch {
      setTorch(undefined) // it said it could, but it can't
    }
  }

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
      <video ref={video} className="size-full object-cover" playsInline muted aria-label={t.camera} />
      {/* where to hold the barcode */}
      <div className="pointer-events-none absolute inset-x-8 top-1/2 h-32 -translate-y-1/2 rounded-xl border-2 border-white/80 shadow-[0_0_0_100vmax_rgba(0,0,0,0.35)]" />
      {torch !== undefined && (
        <Button
          variant="secondary"
          size="icon-lg"
          className="absolute top-3 left-3 rounded-full"
          aria-label={torch ? t.torchOff : t.torchOn}
          aria-pressed={torch}
          onClick={toggleTorch}
        >
          {torch ? <FlashlightOff /> : <Flashlight />}
        </Button>
      )}
    </div>
  )
}

/**
 * Full-screen barcode scanner: camera on top, below it what is going on (`children`, e.g. "Looking up…") and a field
 * to type the code. onCode gets a code read twice in a row (or typed); detection pauses while `paused`, and nothing
 * else can be typed in while `busy` with a code.
 */
export function BarcodeScanner(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCode: (code: string) => void
  paused?: boolean
  busy?: boolean
  children?: React.ReactNode
}) {
  const t = useT().barcode
  const [problem, setProblem] = useState('')
  const [typed, setTyped] = useState('')

  useEffect(() => {
    if (props.open) {
      setProblem('')
      setTyped('')
    }
  }, [props.open])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    event.stopPropagation() // React passes events up through the portal, e.g. to the food form around a Scan button
    const code = typed.replace(/\s/g, '')
    if (/^\d{4,14}$/.test(code)) props.onCode(code)
    else setProblem(t.digits)
  }

  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto max-w-xl gap-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] data-[side=bottom]:top-0 sm:rounded-t-xl sm:data-[side=bottom]:top-[8%]"
        onOpenAutoFocus={focusSheet} // no keyboard over the camera
      >
        <div className="border-b px-4 py-3 pr-12">
          <SheetTitle>{t.title}</SheetTitle>
          <SheetDescription className="sr-only">{t.hold}</SheetDescription>
        </div>
        <CameraView onCode={props.onCode} paused={!!props.paused} onProblem={setProblem} />
        <div className="flex flex-col gap-3 p-4">
          {problem && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {problem}
            </p>
          )}
          {props.children ?? (!problem && <p className="text-sm text-muted-foreground">{t.hold}</p>)}
          <form className="flex gap-2" onSubmit={submit} aria-label={t.typeBarcode}>
            <Input
              aria-label={t.field}
              placeholder={t.placeholder}
              inputMode="numeric"
              className="h-10 flex-1 tabular-nums"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
            <Button type="submit" variant="outline" size="lg" className="h-10" disabled={!typed.trim() || props.busy}>
              {t.lookUp}
            </Button>
          </form>
        </div>
      </SheetContent>
    </Sheet>
  )
}

type ScanState = { name: 'scanning' } | { name: 'looking'; code: string } | { name: 'failed'; code: string; message: string }

/**
 * The Scan button of the add sheet (its `toolbar`): scan → lookup in your foods, foods.db, live OFF → the amount step;
 * not found → "Create food" with the barcode; a live error → the message, Retry or Create food.
 */
export function ScanFoodButton({ actions }: { actions: AddSheetActions }) {
  const t = useT().barcode
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<ScanState>({ name: 'scanning' })
  const asked = useRef(0) // counts the lookups: an answer nobody waits for any more (the scanner closed) changes nothing

  function show(open: boolean) {
    asked.current++
    setState({ name: 'scanning' })
    setOpen(open)
  }

  async function lookup(code: string) {
    const mine = ++asked.current
    setState({ name: 'looking', code })
    const outcome = await lookupBarcode(code)
    if (mine !== asked.current) return
    if (outcome.action === 'retry') return setState({ name: 'failed', code, message: outcome.message })
    setOpen(false)
    if (outcome.action === 'pick') actions.pick(outcome.food)
    else actions.createFood({ barcodes: [code] }, outcome.message)
  }

  return (
    <>
      <Button variant="outline" size="lg" className="h-11" aria-label={t.title} onClick={() => show(true)}>
        <ScanBarcode /> {t.scan}
      </Button>
      <BarcodeScanner open={open} onOpenChange={show} onCode={lookup} paused={state.name !== 'scanning'} busy={state.name === 'looking'}>
        {state.name === 'looking' && (
          <p role="status" className="flex items-center gap-2 text-sm">
            <LoaderCircle className="size-4 animate-spin" aria-hidden /> {t.lookingUp(state.code)}
          </p>
        )}
        {state.name === 'failed' && (
          <div className="flex flex-col gap-2">
            <p role="alert" className="text-sm text-destructive">
              {state.code}: {state.message}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="lg" onClick={() => lookup(state.code)}>
                <RotateCw /> {t.retry}
              </Button>
              <Button variant="outline" size="lg" onClick={() => (setOpen(false), actions.createFood({ barcodes: [state.code] }))}>
                <PackagePlus /> {t.createFood}
              </Button>
              <Button variant="ghost" size="lg" onClick={() => setState({ name: 'scanning' })}>
                {t.scanAgain}
              </Button>
            </div>
          </div>
        )}
      </BarcodeScanner>
    </>
  )
}

/** The Scan button of the barcode field in the food form: the read code is handed over, nothing is looked up. */
export function ScanBarcodeButton({ onCode }: { onCode: (code: string) => void }) {
  const t = useT().barcode
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <ScanBarcode /> {t.scan}
      </Button>
      <BarcodeScanner open={open} onOpenChange={setOpen} onCode={(code) => (setOpen(false), onCode(code))} />
    </>
  )
}
