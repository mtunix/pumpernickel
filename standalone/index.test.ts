import { readFileSync } from 'node:fs'

test("index.html is the client's as it is: a change of the one belongs in the other (each loads the main.tsx beside it)", () => {
  const html = (dir: string) => readFileSync(new URL(`../${dir}/index.html`, import.meta.url), 'utf8')
  expect(html('standalone')).toBe(html('client'))
})
