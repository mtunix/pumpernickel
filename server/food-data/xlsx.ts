import { openZipEntry, readZipEntries, readZipText } from '../platform/zip.ts'

export type Cell = string | number | null

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function decodeXml(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (match, name: string) => {
    if (name[0] !== '#') return entities[name] ?? match
    return String.fromCodePoint(name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1)))
  })
}

/** All <t> texts of an element joined (a shared string may be split into formatted runs). */
function innerText(xml: string) {
  let text = ''
  for (const match of xml.matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)) text += match[1]
  return decodeXml(text)
}

/** Column index of a cell reference like "AB12" (A = 0). */
function columnIndex(reference: string) {
  let index = 0
  for (const char of reference) {
    const code = char.charCodeAt(0)
    if (code < 65 || code > 90) break
    index = index * 26 + code - 64
  }
  return index - 1
}

function parseRow(xml: string, sharedStrings: string[]) {
  const row: Cell[] = []
  for (const [, attributes, content = ''] of xml.matchAll(/<c\b([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
    const reference = attributes.match(/\br="([A-Z]+)/)?.[1]
    const type = attributes.match(/\bt="(\w+)"/)?.[1]
    const value = content.match(/<v>([^<]*)<\/v>/)?.[1]
    let cell: Cell = null
    if (type === 's') cell = sharedStrings[Number(value)] ?? null
    else if (type === 'inlineStr') cell = innerText(content)
    else if (type === 'str' || type === 'e') cell = value === undefined ? null : decodeXml(value)
    else if (value !== undefined) cell = Number(value)
    row[reference ? columnIndex(reference) : row.length] = cell
  }
  return row
}

/**
 * Streams the rows of the first worksheet of an .xlsx file, each as an array of cell values by column.
 * The sheet XML of the BLS is about 100 MB, so it is read in chunks and never held in memory as a whole.
 */
export async function* readXlsxRows(path: string): AsyncGenerator<Cell[]> {
  const entries = await readZipEntries(path)
  const sheet = entries.find((entry) => entry.name === 'xl/worksheets/sheet1.xml')
  if (!sheet) throw new Error(`${path} has no first worksheet`)
  const stringsEntry = entries.find((entry) => entry.name === 'xl/sharedStrings.xml')
  const stringsXml = stringsEntry ? await readZipText(path, stringsEntry) : ''
  const sharedStrings = [...stringsXml.matchAll(/<si>(.*?)<\/si>/gs)].map((match) => innerText(match[1]))

  const stream = openZipEntry(path, sheet).setEncoding('utf8')
  let buffer = ''
  for await (const chunk of stream) {
    buffer += chunk
    let start = 0
    for (let end = buffer.indexOf('</row>'); end >= 0; end = buffer.indexOf('</row>', start)) {
      yield parseRow(buffer.slice(buffer.lastIndexOf('<row', end), end), sharedStrings)
      start = end + 6
    }
    buffer = buffer.slice(start)
  }
}
