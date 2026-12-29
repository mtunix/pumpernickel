import { act, renderHook } from '@testing-library/react'
import { navigate, navigateUp, parseRoute, routeUrl, usePathname, useRoute, type Route } from './router.ts'

const parse = (url: string) => parseRoute(new URL(url, 'https://app.test'))

test('every route has its own URL and comes back from it', () => {
  const routes: [Route, string][] = [
    [{ tab: 'today' }, '/'],
    [{ tab: 'today', date: '2026-12-14' }, '/?date=2026-12-14'],
    [{ tab: 'training' }, '/training'],
    [{ tab: 'training', date: '2026-12-14' }, '/training?date=2026-12-14'],
    [{ tab: 'history' }, '/history'],
    [{ tab: 'welcome' }, '/welcome'],
    [{ tab: 'more' }, '/more'],
    ...(['plan', 'skills', 'exercises', 'profile', 'supplements', 'data', 'settings', 'about', 'account', 'users'] as const).map((page): [Route, string] => [
      { tab: 'more', page },
      `/more/${page}`,
    ]),
    [{ tab: 'more', page: 'skills', skill: 'front-lever' }, '/more/skills/front-lever'],
    [{ tab: 'more', page: 'foods' }, '/more/foods'],
    [{ tab: 'more', page: 'foods', foodsTab: 'recipes' }, '/more/foods/recipes'],
    [{ tab: 'more', page: 'foods', foodsTab: 'combos' }, '/more/foods/combos'],
    [{ tab: 'more', page: 'exercises', exercisesTab: 'bands' }, '/more/exercises/bands'],
    [{ tab: 'more', page: 'exercises', exercisesTab: 'gyms' }, '/more/exercises/gyms'],
    [{ tab: 'more', page: 'exercises', exercisesTab: 'gyms', addGym: true }, '/more/exercises/gyms?add=1'],
    [{ tab: 'today', addFood: true }, '/?add=1'],
    [{ tab: 'more', page: 'exercises', exercisesTab: 'equipment' }, '/more/exercises/equipment'],
  ]
  for (const [route, url] of routes) {
    expect(routeUrl(route)).toBe(url)
    expect(parse(url)).toEqual(route)
  }
})

test('unknown or broken URLs fall back to the nearest page', () => {
  expect(parse('/nothing/here')).toEqual({ tab: 'today' })
  expect(parse('/index.html')).toEqual({ tab: 'today' })
  expect(parse('/index.html?date=2026-12-14')).toEqual({ tab: 'today', date: '2026-12-14' })
  expect(parse('/today?date=2026-12-14')).toEqual({ tab: 'today', date: '2026-12-14' })
  expect(parse('/?date=yesterday')).toEqual({ tab: 'today' })
  expect(parse('/?date=2026-13-45')).toEqual({ tab: 'today' }) // no such day: nothing that could be shown
  expect(parse('/training?date=2026-02-30')).toEqual({ tab: 'training' })
  expect(parse('/history?date=2026-12-14')).toEqual({ tab: 'history' })
  expect(parse('/more/nothing')).toEqual({ tab: 'more' })
  expect(parse('/more/plan/extra')).toEqual({ tab: 'more', page: 'plan' })
  expect(parse('/more/plan/recipes')).toEqual({ tab: 'more', page: 'plan' }) // tabs are Foods' and Exercises' own
  expect(parse('/more/skills/back-flip')).toEqual({ tab: 'more', page: 'skills' }) // no skill this version knows
  expect(parse('/more/plan/front-lever')).toEqual({ tab: 'more', page: 'plan' })
  expect(parse('/more/foods/foods')).toEqual({ tab: 'more', page: 'foods' })
  expect(parse('/more/exercises/recipes')).toEqual({ tab: 'more', page: 'exercises' })
  expect(parse('/more/exercises/bands?add=1')).toEqual({ tab: 'more', page: 'exercises', exercisesTab: 'bands' })
  expect(parse('/training/')).toEqual({ tab: 'training' })
  // A date only belongs to Today and Training.
  expect(routeUrl({ tab: 'history', date: '2026-12-14' })).toBe('/history')
  expect(routeUrl({ tab: 'more', page: 'foods', foodsTab: 'foods' })).toBe('/more/foods') // the first tab: no segment
})

test('navigate adds a history entry or replaces it; the hooks follow, back and forward too', async () => {
  const { result } = renderHook(() => useRoute())
  const pathname = renderHook(() => usePathname()).result
  expect(result.current).toEqual({ tab: 'today' })
  expect(pathname.current).toBe('/')
  const length = window.history.length

  act(() => navigate({ tab: 'more', page: 'plan' }))
  expect(result.current).toEqual({ tab: 'more', page: 'plan' })
  expect(window.location.pathname).toBe('/more/plan')
  expect(pathname.current).toBe('/more/plan')
  expect(window.history.length).toBe(length + 1)

  act(() => navigate({ tab: 'more', page: 'plan' })) // the same page again: nothing
  expect(window.history.length).toBe(length + 1)

  act(() => navigate({ tab: 'training', date: '2026-12-14' }, { replace: true }))
  expect(window.location.pathname + window.location.search).toBe('/training?date=2026-12-14')
  expect(window.history.length).toBe(length + 1)

  await act(async () => {
    const popped = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))
    window.history.back()
    await popped
  })
  expect(result.current).toEqual({ tab: 'today' })
})

test('navigateUp steps back when the page was opened from there, else replaces the entry', async () => {
  const { result } = renderHook(() => useRoute())
  act(() => navigate({ tab: 'more' }))
  act(() => navigate({ tab: 'more', page: 'data' }))
  await act(async () => {
    const popped = new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))
    navigateUp({ tab: 'more' })
    await popped
  })
  expect(result.current).toEqual({ tab: 'more' })
  expect(window.location.pathname).toBe('/more')

  // Opened straight from Today (or by a reload): Up goes to More without going back to Today.
  act(() => navigate({ tab: 'today' }))
  act(() => navigate({ tab: 'more', page: 'profile' }))
  const before = window.history.length
  act(() => navigateUp({ tab: 'more' }))
  expect(result.current).toEqual({ tab: 'more' })
  expect(window.history.length).toBe(before)
})

test('what a page kept in its history entry stays while the page does, not when another takes the entry', () => {
  act(() => navigate({ tab: 'today' }))
  act(() => navigate({ tab: 'more', page: 'exercises' }))
  const kept = { previous: '/', scrolledTo: 800 }
  window.history.replaceState({ ...window.history.state, scrolledTo: 800 }, '')
  act(() => navigate({ tab: 'more', page: 'exercises', exercisesTab: 'gyms' }, { replace: true }))
  expect(window.history.state).toEqual(kept)
  act(() => navigateUp({ tab: 'more', page: 'skills' }))
  expect(window.history.state).toEqual({ previous: '/' })

  window.history.replaceState(kept, '', '/more/skills/front-lever')
  act(() => navigateUp({ tab: 'more', page: 'skills' })) // from a skill to the list, never opened before
  expect(window.location.pathname).toBe('/more/skills')
  expect(window.history.state).toEqual({ previous: '/' })
  window.history.replaceState(null, '', '/more/skills/front-lever') // opened by a link
  act(() => navigateUp({ tab: 'more', page: 'skills' }))
  expect(window.history.state).toBeNull()
})
