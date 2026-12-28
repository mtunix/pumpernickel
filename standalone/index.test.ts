import { readFileSync } from 'node:fs'
import { themes } from '../client/themes/index.ts'

test("index.html is the client's but for the sign of the start: a change of the one belongs in the other (each loads the main.tsx beside it)", () => {
  const html = (dir: string) => readFileSync(new URL(`../${dir}/index.html`, import.meta.url), 'utf8')
  const start = / *<!-- Until the data is open[^]*?<div id="start">[^]*?\n {4}<\/div>\n/
  expect(html('standalone')).toMatch(start)
  expect(html('standalone').replace(start, '')).toBe(html('client'))
})

test('the sign of the start needs no other file for its size and its background, light and dark: the one every theme has', () => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8')
  const [, light, dark] = html.match(/html {\s*background: (#\w{6});[^]*?prefers-color-scheme: dark[^]*?background: (#\w{6});/) ?? []
  for (const theme of themes) expect({ light, dark }).toEqual({ light: theme.light.muted, dark: theme.dark.muted })
  expect(html).toMatch(/#start img {[^}]*width: 5rem/)
  expect(html.match(/<div id="start">[^]*<\/div>/)![0]).not.toContain('class=')
})
