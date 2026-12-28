const umlauts: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }

/**
 * Lower case, letters and digits only; umlauts spelled out (ä → ae) or just stripped (ä → a), other accents dropped.
 * Composed first (NFC): an ä can also be stored as an a and its dots, which look the same.
 */
function fold(text: string, spellOut: boolean) {
  const lower = text.normalize('NFC').toLowerCase()
  return (spellOut ? lower.replace(/[äöüß]/g, (char) => umlauts[char]) : lower.replaceAll('ß', 'ss'))
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * The text that is indexed for search: umlauts spelled out ("Müsli" → "muesli"), then the words that read
 * differently with the umlauts just stripped ("musli"), then neighbouring words joined ("Hafer Flocken" →
 * "haferflocken"). A query is folded the spelled-out way, so "müsli", "muesli" and "musli" all find "Müsli",
 * "strasse" finds "Straße" and "haferflocken" finds "Hafer Flocken".
 */
export function searchText(text: string) {
  const spelled = fold(text, true).split(' ')
  const stripped = /[äöüß]/i.test(text.normalize('NFC')) ? fold(text, false).split(' ') : spelled // (else the same)
  const differing = spelled.flatMap((word, i) => (stripped[i] && stripped[i] !== word ? [stripped[i]] : []))
  const joined = spelled.flatMap((word, i) => (i > 0 && /^\p{L}+$/u.test(word) && /^\p{L}+$/u.test(spelled[i - 1]) ? [spelled[i - 1] + word] : []))
  return [...spelled, ...differing, ...joined].join(' ')
}

/** The words of a search query, folded like searchText (at most 6). */
export function queryWords(query: string) {
  return fold(query.slice(0, 100), true).split(' ').filter(Boolean).slice(0, 6)
}

/**
 * A folded query word for English names (USDA: "Apples, raw", "Egg, whole"): the part its singular and plural share,
 * which every match must contain ("apples" → "appl"), and the forms that count as the whole word ("appl", "apple",
 * "apples"). So "apple" finds "Apples, raw" as a whole word, and "eggs" finds "Egg, whole".
 */
export function englishForms(word: string): { stem: string; forms: string[] } {
  const shorter = (stem: string, forms: string[]) => (stem.length >= 3 ? { stem, forms } : { stem: word, forms })
  if (!/^\p{L}{3,}$/u.test(word)) return { stem: word, forms: [word] }
  if (word.endsWith('ies')) {
    const stem = word.slice(0, -3)
    const singular = word.slice(0, -1) // cookies, pies; "berrie" is no word and finds nothing
    return stem.length >= 3 ? { stem, forms: [stem + 'y', singular, word] } : { stem: singular, forms: [singular, word] }
  }
  if (word.endsWith('es')) return shorter(word.slice(0, -2), [word.slice(0, -2), word.slice(0, -1), word]) // tomatoes, apples
  if (/[^su]s$/.test(word)) return shorter(word.slice(0, -1), [word.slice(0, -1), word]) // eggs; not glass, hummus
  if (/[^aeiou]y$/.test(word)) return shorter(word.slice(0, -1), [word, word.slice(0, -1) + 'ies']) // berry
  return { stem: word, forms: [word, `${word}s`, `${word}es`] }
}
