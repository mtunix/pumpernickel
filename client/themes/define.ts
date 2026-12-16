// What a theme file gives (see index.ts for how to add one). Kept apart from index.ts, which loads the theme files.

/** The colours a theme gives, each a CSS custom property (--background, …). */
export const themeColorNames = [
  // shadcn/ui's colours (https://ui.shadcn.com/docs/theming): a surface and the text on it
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  // buttons, links, progress, selected and done states; ring is the focus outline
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'destructive',
  // done, complete, saved, in the zone, a new best: always a green, whatever the accent (bg-success, text-success)
  'success',
  'success-foreground',
  'border',
  'input',
  'ring',
  // The History grid and the kcal bars: a one-hue ramp low → in the 8–12 zone → high, each fill with its own ink
  // for the number on it. In light mode it runs light → dark, in dark mode dark → light (high is the strongest).
  'zone-low',
  'zone-low-ink',
  'zone-in',
  'zone-in-ink',
  'zone-high',
  'zone-high-ink',
] as const

export type ThemeColorName = (typeof themeColorNames)[number]
export type ThemeColors = Record<ThemeColorName, string>

export type Theme = {
  /** The file's name without .theme.ts, kept in the settings: lower-case words joined by "-". */
  id: string
  /** Shown in More → Settings, in every language (a name, not a description). */
  name: string
  light: ThemeColors
  dark: ThemeColors
}

/** Lets TypeScript check a theme file: export default defineTheme({ … }). */
export const defineTheme = (theme: Theme) => theme
