import { parseRoute, routeUrl } from '../app/router.ts'
import { addressOf, fileUrl, pathOf } from './base.ts'

test('at the root, as every server has it, a path is the address', () => {
  expect([fileUrl('icons/icon.svg'), addressOf('/more?x=1'), pathOf('/more')]).toEqual(['/icons/icon.svg', '/more?x=1', '/more'])
})

test('in a folder every address has it, and no path does', () => {
  vi.stubEnv('BASE_URL', '/pumpernickel/')
  onTestFinished(() => void vi.unstubAllEnvs())
  expect([fileUrl('sw.js'), addressOf('/'), addressOf('/more?x=1')]).toEqual(['/pumpernickel/sw.js', '/pumpernickel/', '/pumpernickel/more?x=1'])
  expect(['/pumpernickel/', '/pumpernickel', '/pumpernickel/more', '/pumpernickels'].map(pathOf)).toEqual(['/', '/', '/more', '/pumpernickels'])
  const url = routeUrl({ tab: 'more', page: 'foods', foodsTab: 'recipes' })
  expect(url).toBe('/pumpernickel/more/foods/recipes')
  expect(parseRoute({ pathname: url, search: '' })).toEqual({ tab: 'more', page: 'foods', foodsTab: 'recipes' })
  expect(routeUrl({ tab: 'today', date: '2026-12-14' })).toBe('/pumpernickel/?date=2026-12-14')
})
