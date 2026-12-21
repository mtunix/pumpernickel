// Resistance bands as shown (More → Exercises → Bands; the rules of a band are shared/training/bands.ts): the colour
// of each band's swatch and its range in the units shown.
import type { BandColour } from '../../shared/training/bands.ts'
import { formatNumber, kgToShown, type UnitSystem, weightUnit } from '../common/units.ts'

/**
 * The fill of a band's swatch: the band's own colour, the same in every theme and mode. Its outline (the text colour
 * at bandOutline, over the card) is what makes it stand off the card where the fill doesn't (a black band in dark
 * mode, a yellow one in light mode): client/themes/themes.test.ts checks it in every theme.
 */
export const bandFills: Record<BandColour, string> = {
  yellow: '#facc15',
  orange: '#f97316',
  red: '#dc2626',
  green: '#16a34a',
  blue: '#2563eb',
  purple: '#9333ea',
  black: '#171717',
  grey: '#9ca3af',
}

/** How strong a swatch's outline is: the theme's text colour (--foreground) at this share. */
export const bandOutline = 0.6

/** A band's range as shown: "7–16 kg", "15–35 lb"; one value printed on it: "11 kg". */
export function bandRangeText(minKg: number, maxKg: number, units: UnitSystem) {
  const [min, max] = [minKg, maxKg].map((kg) => formatNumber(kgToShown(kg, units), { digits: 1 }))
  return `${min === max ? min : `${min}–${max}`} ${weightUnit(units)}`
}
