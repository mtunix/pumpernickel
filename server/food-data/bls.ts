import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { round, type Nutrients, type RefFood } from '../../shared/food-data/item.ts'
import { readXlsxRows, type Cell } from './xlsx.ts'
import { openZipEntry, readZipEntries } from '../platform/zip.ts'

/** BLS 4.0 from blsdb.de ("Download BLS-Daten"), CC BY 4.0, Max Rubner-Institut. A zip with the data .xlsx. */
export const blsDownloadUrl = 'https://blsdb.de/assets/uploads/BLS_4_0_2025_DE.zip'

// EuroFIR component codes that start the header of a value column, e.g. "ENERCC Energie (Kilokalorien) [kcal/100g]".
const components = {
  kcal: 'ENERCC',
  protein: 'PROT625',
  carbs: 'CHO', // available carbohydrates, as on EU labels
  sugar: 'SUGAR',
  fat: 'FAT',
  saturatedFat: 'FASAT',
  fibre: 'FIBT',
  salt: 'NACL',
  sodium: 'NA', // mg; salt = sodium × 2.5 when NACL is missing
  alcohol: 'ALC',
}

/** A BLS value: "-" is a gap, "<LOD", "<LOQ" and "TR" (traces) count as 0. */
function blsNumber(cell: Cell | undefined) {
  if (typeof cell === 'number') return cell
  if (typeof cell === 'string' && /^(<LO[DQ]|TR)/.test(cell)) return 0
  return null
}

/** Rows of the BLS data sheet (first column the code, second the German name) as reference foods. */
export async function* readBlsXlsx(path: string): AsyncGenerator<RefFood> {
  type Columns = Record<keyof typeof components, number>
  let columns: Columns | null = null
  for await (const row of readXlsxRows(path)) {
    if (!columns) {
      const headers = row.map((cell) => String(cell ?? ''))
      const find = (code: string) => {
        const index = headers.findIndex((header) => header.startsWith(`${code} `))
        if (index < 0) throw new Error(`BLS file has no ${code} column`)
        return index
      }
      if (!/code/i.test(headers[0])) throw new Error('BLS file does not start with the BLS code column')
      columns = Object.fromEntries(Object.entries(components).map(([key, code]) => [key, find(code)])) as Columns
      continue
    }
    const code = String(row[0] ?? '').trim()
    const name = String(row[1] ?? '').trim()
    if (!code || !name) continue
    const value = (key: keyof typeof components) => {
      const number = blsNumber(row[columns![key]])
      return number === null ? null : round(number)
    }
    const sodium = value('sodium')
    const nutrients: Nutrients = {
      kcal: value('kcal'),
      protein: value('protein'),
      carbs: value('carbs'),
      sugar: value('sugar'),
      fat: value('fat'),
      saturatedFat: value('saturatedFat'),
      fibre: value('fibre'),
      salt: value('salt') ?? (sodium === null ? null : round((sodium * 2.5) / 1000)),
    }
    if (nutrients.kcal === null) continue
    yield {
      source: 'bls',
      refId: code,
      name,
      brand: null,
      unit: 'g', // the BLS gives everything per 100 g edible portion, drinks too
      nutrients,
      alcohol: value('alcohol'),
      quantity: null,
      packageAmount: null,
      servingName: null, // BLS 4.0 has no portion sizes
      servingAmount: null,
      popularity: null,
      countries: [],
      nutriscore: null,
    }
  }
}

/**
 * Reads the BLS from the downloaded zip (or the data .xlsx itself). The .xlsx inside the zip is unpacked to
 * `workPath` first, because reading an .xlsx needs random access.
 */
export async function* readBls(path: string, workPath: string): AsyncGenerator<RefFood> {
  const entries = await readZipEntries(path)
  if (entries.some((entry) => entry.name === 'xl/workbook.xml')) return yield* readBlsXlsx(path)
  const sheets = entries.filter((entry) => /\.xlsx$/i.test(entry.name))
  const data = sheets.find((entry) => /daten/i.test(entry.name)) ?? sheets.sort((a, b) => b.size - a.size)[0]
  if (!data) throw new Error(`${path} contains no .xlsx file`)
  try {
    await pipeline(openZipEntry(path, data), createWriteStream(workPath))
    yield* readBlsXlsx(workPath)
  } finally {
    await rm(workPath, { force: true })
  }
}
