// The colour theme (More → Settings): the id of one of the client's themes (client/themes/). The themes live in the
// client only, so the server keeps any well-formed id; the client shows its default for an id it does not have (a
// theme removed again, or one added on another build).

/** The theme of a new install. */
export const defaultThemeId = 'pumpernickel'

/** A theme id: lower-case letters and digits in words joined by "-", as a theme's file name (rye-field.theme.ts). */
export const isThemeId = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 40 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
