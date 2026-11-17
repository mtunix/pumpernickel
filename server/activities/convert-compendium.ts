// Turns the official 2024 Adult Compendium PDF into compendium-2024.json (run once per new version):
//   curl -o .cache/compendium/adult.pdf https://pacompendium.com/wp-content/uploads/2025/02/1_2024-adult-compendium_1_2024.pdf
//   pdftotext -layout .cache/compendium/adult.pdf .cache/compendium/adult.txt
//   node server/activities/convert-compendium.ts .cache/compendium/adult.txt
// Codes, MET values and descriptions are copied unchanged (the Compendium's terms ask not to change them).
import { readFileSync, writeFileSync } from 'node:fs'

const row = /^\s*(.+?)\s+(\d{5})\s+(\d+(?:\.\d+)?)\s*(.*)$/

export function parseCompendium(text: string) {
  const lines = text.split('\n')
  const activities: { code: string; met: number; heading: string; description: string }[] = []
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(row)
    if (!match) continue
    const [, heading, code, met, rest] = match
    // A long description is wrapped around its row: one line above, one below, nothing on the row itself.
    const description = rest.trim() || `${lines[i - 1].trim()} ${lines[i + 1].trim()}`
    activities.push({ code, met: Number(met), heading: heading.trim(), description: description.replace(/\s+/g, ' ') })
  }
  return activities
}

if (import.meta.main) {
  const activities = parseCompendium(readFileSync(process.argv[2], 'utf8'))
  const json = '[\n' + activities.map((activity) => JSON.stringify(activity)).join(',\n') + '\n]\n'
  writeFileSync(new URL('compendium-2024.json', import.meta.url), json)
  console.log(`${activities.length} activities`)
}
