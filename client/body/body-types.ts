// The body API's shapes the client reads in several places (the waist line on Today, its history on Body, the
// offline overlay in offline/writes.ts).

export type Measured = { date: string; cm: number }

/** GET /api/waist/:date: the date's waist and neck, the last ones measured up to it and the body fat then. */
export type Waist = {
  date: string
  cm: number | null
  neckCm: number | null
  last: Measured | null
  lastNeck: Measured | null // used for the body fat of later waists measured without one
  bodyFatPct: number | null // of the last waist, by the US Navy method (men; needs the profile's height); offline it stays as loaded
}

/** A row of GET /api/waist?from&to. */
export type WaistRow = { date: string; cm: number; neckCm: number | null; bodyFatPct: number | null }
