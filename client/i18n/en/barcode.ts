// Scanning a barcode: the scanner sheet and its Scan buttons (diary/barcode/BarcodeScanner.tsx), the lookup's messages
// (diary/barcode/barcode.ts).

export const barcode = {
  title: 'Scan barcode',
  hold: 'Hold the barcode inside the frame.',
  camera: 'Camera',
  torchOn: 'Torch on',
  torchOff: 'Torch off',
  /** Why the camera can't be used. */
  cameraDenied: 'Camera access was denied. Allow the camera for this site in the browser settings, or type the barcode below.',
  noCamera: 'No camera found. Type the barcode below.',
  cameraBusy: 'The camera is busy (another app is using it). Close that app and try again.',
  needsHttps: "This browser can't use the camera here (it needs HTTPS). Type the barcode below.",
  couldNotStart: "The barcode reader couldn't start. Type the barcode below.",
  /** Typing the code instead. */
  typeBarcode: 'Type barcode',
  field: 'Barcode',
  placeholder: 'or type the barcode',
  digits: 'A barcode has 4 to 14 digits.',
  lookUp: 'Look up',
  scan: 'Scan',
  lookingUp: (code: string) => `Looking up ${code}…`,
  retry: 'Retry',
  createFood: 'Create food',
  scanAgain: 'Scan again',
  /** The lookup's answer (diary/barcode/barcode.ts). */
  notFound: 'Not found — create it. The barcode is filled in.',
  notInFoods: 'Not in your foods or the food database.',
  liveErrors: {
    rateLimited: 'Open Food Facts allows only a few lookups per minute. Try again in a minute.',
    timeout: "Open Food Facts didn't answer in time. Try again.",
    unavailable: "Open Food Facts can't be reached right now. Try again later.",
  } as Record<string, string>,
  failed: (status: number) => `The lookup failed (${status}). Try again.`,
  offline: "Offline: this barcode isn't one of your foods. The food database needs a connection.",
}
