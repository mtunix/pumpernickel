import { readFileSync } from 'node:fs'

test("index.html is the client's but for the sign of the start: a change of the one belongs in the other (each loads the main.tsx beside it)", () => {
  const html = (dir: string) => readFileSync(new URL(`../${dir}/index.html`, import.meta.url), 'utf8')
  const start = / *<!-- Until the data is open[^]*?<div id="start">[^]*?\n {4}<\/div>\n/
  expect(html('standalone')).toMatch(start)
  expect(html('standalone').replace(start, '')).toBe(html('client'))
})
