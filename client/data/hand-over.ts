// Giving a person a file the app made itself: on a phone or tablet the share sheet, as a download there ends up where
// few find it (on an iPhone's home screen there is none); else a download.
import { saveFile } from './download.ts'

/**
 * Hands file over. cancelled: the person closed the share sheet. tapAgain: the browser wants a tap right before it
 * opens the sheet, and making the file took longer than that.
 */
export async function handOver(file: File): Promise<'given' | 'cancelled' | 'tapAgain'> {
  if (window.matchMedia?.('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'given'
    } catch (error) {
      const { name } = error as Error
      if (name === 'AbortError') return 'cancelled'
      if (name === 'NotAllowedError' && !navigator.userActivation?.isActive) return 'tapAgain'
    }
  }
  saveFile(file, file.name)
  return 'given'
}
