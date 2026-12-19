// The fallback detector for browsers without BarcodeDetector (Firefox, desktop Chrome on Linux, Safari < 17).
// Loaded lazily by barcode.ts. The wasm file is bundled by Vite (dist/assets/zxing_reader-<hash>.wasm) and served
// by the app, not by zxing-wasm's default CDN, so scanning keeps working without the internet.
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import type { Detector } from './barcode.ts'

prepareZXingModule({
  overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
})

/** Reads the current video frame through a canvas. Same results shape as BarcodeDetector. */
export function zxingDetector(): Detector {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  return {
    async detect(video) {
      if (!context || !video.videoWidth) return []
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      context.drawImage(video, 0, 0)
      const results = await readBarcodes(context.getImageData(0, 0, canvas.width, canvas.height), {
        formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'],
        tryHarder: true,
        maxNumberOfSymbols: 1,
      })
      return results.filter((result) => result.isValid).map((result) => ({ rawValue: result.text, format: result.format }))
    },
  }
}
