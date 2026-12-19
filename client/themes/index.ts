// The colour themes (More → Settings → Theme). Each theme is one file in this folder named <id>.theme.ts, found here
// by name, so adding a theme is adding a file: copy rye-field.theme.ts, give it its own id (the file name) and name,
// and change the colours. Every colour in define.ts is needed in both modes (TypeScript says which is missing), as
// #rrggbb, #rrggbbaa or oklch(…); themes.test.ts checks the contrast of each text on its background and the History
// ramp of every theme. client/common/theme.ts puts the chosen theme on the page; client/styles.css maps the colours to
// Tailwind's classes (bg-primary, text-muted-foreground, …).
import { defaultThemeId } from '../../shared/theme.ts'
import { type Theme, type ThemeColors, themeColorNames } from './define.ts'

export { defineTheme, type Theme, type ThemeColorName, type ThemeColors, themeColorNames } from './define.ts'

const files = import.meta.glob<Theme>('./*.theme.ts', { eager: true, import: 'default' })

/** Every theme: the default first, then by name. */
export const themes: Theme[] = Object.values(files).sort(
  (a, b) => Number(b.id === defaultThemeId) - Number(a.id === defaultThemeId) || a.name.localeCompare(b.name),
)

/** The file each theme came from (themes.test.ts checks that it matches the id). */
export const themeFiles = Object.fromEntries(Object.entries(files).map(([path, theme]) => [theme.id, path]))

/** The theme with this id; the default for an id there is no theme for. */
export const themeById = (id: string): Theme => themes.find((theme) => theme.id === id) ?? themes.find((theme) => theme.id === defaultThemeId)!

/** The theme as CSS: its light colours on :root, its dark colours on .dark (main.tsx sets it as the phone is). */
export function themeCss(theme: Theme): string {
  const block = (colors: ThemeColors) => themeColorNames.map((name) => `  --${name}: ${colors[name]};`).join('\n')
  return `:root {\n${block(theme.light)}\n}\n.dark {\n${block(theme.dark)}\n}\n`
}
