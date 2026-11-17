/** A CSV field, quoted when it holds a comma, quote or line break. */
export function csvField(value: string) {
  return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}
