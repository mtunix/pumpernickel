/** A CSV field, quoted when it holds a comma, quote or line break. */
export function csvField(value: string) {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}
