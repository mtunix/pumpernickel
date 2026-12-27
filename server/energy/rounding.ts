// The decimals the energy's answers are rounded to: one for macros, salt and kg shown, two for the pace and changes.
export const round1 = (value: number) => Math.round(value * 10) / 10
export const round2 = (value: number) => Math.round(value * 100) / 100
