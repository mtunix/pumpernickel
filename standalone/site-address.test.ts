import { siteFolder } from './site-address.ts'

test.each([
  ['a project of a GitHub account', 'https://someone.github.io/pumpernickel/', '/pumpernickel/'],
  ['the same without its last slash', 'https://someone.github.io/pumpernickel', '/pumpernickel/'],
  ['a domain of its own', 'https://pumpernickel.example.com', '/'],
  ['this computer', 'http://localhost:4173/pumpernickel/', '/pumpernickel/'],
  ['no address said', undefined, '/'],
  ['an empty setting', '', '/'],
])('the folder the app is built for: %s', (_what, address, folder) => {
  expect(siteFolder(address)).toBe(folder)
})

test.each([
  ['no https: the browser gives the app no storage there', 'http://pumpernickel.example.com/'],
  ['no address', 'pumpernickel.example.com'],
  ['a page of the app', 'https://pumpernickel.example.com/?a=1'],
])('an address the app can not be at stops the build: %s', (_why, address) => {
  expect(() => siteFolder(address)).toThrow(`SITE_URL: ${address}`)
})
