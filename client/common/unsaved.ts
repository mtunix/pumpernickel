/**
 * What is typed over a saved row, without the fields still as they were sent: those are saved now. A field typed in
 * while the save was on its way stays, unsaved.
 */
export const withoutSent = <T extends object>(typed: Partial<T>, sent: T | undefined) =>
  Object.fromEntries(Object.entries(typed).filter(([key, value]) => !sent || value !== sent[key as keyof T])) as Partial<T>
