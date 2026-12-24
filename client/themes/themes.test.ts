// Every theme in client/themes/: found by its file, complete, and readable: each text on its background at least
// 4.5:1 (WCAG AA), each number in the History grid on its fill, and the History ramp a one-way ramp that stands off
// the card (the checks of the dataviz palette validator's ordinal mode).
import { defaultThemeId, isThemeId } from '../../shared/theme.ts'
import { type Theme, themeById, themeColorNames, themeCss, themeFiles, themes, type ThemeColors } from './index.ts'
import { bandOutline } from '../training/bands.ts'

/** A colour as linear sRGB (0–1 each): #rrggbb or oklch(L C H). Others (a colour with alpha) are refused. */
function linearRgb(color: string): [number, number, number] {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)
  if (hex) {
    return [0, 2, 4].map((i) => {
      const c = parseInt(hex[1].slice(i, i + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
  }
  const oklch = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(color)
  if (!oklch) throw new Error(`${color}: write an opaque colour as #rrggbb or oklch(L C H)`)
  const L = Number(oklch[1]) / (oklch[2] ? 100 : 1)
  const [a, b] = [Math.cos, Math.sin].map((f) => Number(oklch[3]) * f((Number(oklch[4]) * Math.PI) / 180))
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  return [
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}

const luminance = (color: string) => {
  const [r, g, b] = linearRgb(color)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The WCAG contrast ratio of two colours. */
export function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

/** OKLab lightness (0–1), as the palette validator measures the steps of a ramp. */
const lightness = (color: string) => {
  const [r, g, b] = linearRgb(color)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
}

/** color at alpha over surface, as the browser composites it (in sRGB): #rrggbb. */
function over(color: string, alpha: number, surface: string) {
  const srgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
  const [top, bottom] = [color, surface].map((value) => linearRgb(value).map(srgb))
  const mixed = top.map((c, i) => Math.round((c * alpha + bottom[i] * (1 - alpha)) * 255))
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

/** Text colour on surface colour, each read at least 4.5:1. */
const textPairs: [keyof ThemeColors, keyof ThemeColors][] = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'card'],
  ['muted-foreground', 'background'],
  ['accent-foreground', 'accent'],
  ['primary', 'card'], // links and selected text (text-primary)
  ['primary', 'background'],
  ['destructive', 'card'], // a refusal's error line (text-destructive)
  ['success-foreground', 'success'], // a filled done tick
  ['success', 'card'], // "All 4 taken", "Saved", "✓ weighed in"
  ['success', 'background'],
  ['zone-low-ink', 'zone-low'],
  ['zone-in-ink', 'zone-in'],
  ['zone-high-ink', 'zone-high'],
]

test('the themes are found by file, the default first', () => {
  expect(themes.map((theme) => theme.id).slice(0, 2)).toEqual(['pumpernickel', 'rye-field'])
  expect(themes[0].id).toBe(defaultThemeId)
  expect(themeById('no-such-theme').id).toBe(defaultThemeId)
  expect(themeById('rye-field').name).toBe('Rye Field')
})

describe.each(themes.map((theme): [string, Theme] => [theme.id, theme]))('theme %s', (id, theme) => {
  test('its id is its file name, unique, and a name to show', () => {
    expect(isThemeId(id)).toBe(true)
    expect(themeFiles[id]).toBe(`./${id}.theme.ts`)
    expect(themes.filter((other) => other.id === id)).toHaveLength(1)
    expect(theme.name.trim()).not.toBe('')
    expect(themes.filter((other) => other.name === theme.name)).toHaveLength(1)
  })

  test('it has every colour in both modes, and they go on :root and .dark', () => {
    const css = themeCss(theme)
    for (const mode of [theme.light, theme.dark]) {
      expect(Object.keys(mode).sort()).toEqual([...themeColorNames].sort())
      for (const name of themeColorNames) expect(css).toContain(`--${name}: ${mode[name]};`)
    }
    expect(css).toMatch(/^:root \{[^}]+\}\n\.dark \{[^}]+\}\n$/)
  })

  test.each(['light', 'dark'] as const)('%s: every text reads at least 4.5:1 on its background', (mode) => {
    const colors = theme[mode]
    const low = textPairs
      .map(([text, surface]) => ({ pair: `${text} on ${surface}`, ratio: contrast(colors[text], colors[surface]) }))
      .filter(({ ratio }) => ratio < 4.5)
    expect(low).toEqual([])
  })

  // The swatch of a band or of a gym's colour (More → Exercises) is its own colour in every theme: its outline makes it
  // show where the fill would not (a black band in dark mode, a white hold in light mode), at least 3:1 (WCAG's for a
  // graphic).
  test.each(['light', 'dark'] as const)("%s: a band's swatch stands off the card by its outline", (mode) => {
    const colors = theme[mode]
    const outline = over(colors.foreground, bandOutline, colors.card)
    expect(contrast(outline, colors.card)).toBeGreaterThanOrEqual(3)
  })

  test.each(['light', 'dark'] as const)('%s: the History ramp runs one way and stands off the card', (mode) => {
    const colors = theme[mode]
    const steps = [colors['zone-low'], colors['zone-in'], colors['zone-high']].map(lightness)
    // light mode: light → dark; dark mode: dark → light (high is the strongest either way); visible steps
    const gaps = steps.slice(1).map((step, i) => (mode === 'light' ? steps[i] - step : step - steps[i]))
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(0.06)
    for (const fill of ['zone-low', 'zone-in', 'zone-high'] as const) expect(contrast(colors[fill], colors.card)).toBeGreaterThanOrEqual(2)
  })
})
