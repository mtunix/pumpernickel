// The open page lives in the URL, so a reload (or a link, or the phone's back button) shows the same page.
//   /                     Today            ?date=2026-12-14 for another day than today; ?add=1 with the add sheet open (App
//                                          takes it off the URL at once)
//   /training             Training         ?date= as above
//   /history              History
//   /more                 More
//   /more/<page>          a page behind More (plan, skills, exercises, foods, profile, supplements, data, settings, about,
//                         account; users: an admin's)
//   /more/skills/<id>     one skill, e.g. /more/skills/front-lever
//   /more/foods/<tab>     Foods on its Recipes or Combos tab
//   /more/exercises/<tab> Exercises on its Bands, Gyms or Equipment tab; gyms?add=1 with the form for a first gym open
//   /welcome              the first-run setup (full screen, no bottom bar; App opens it once for a new install)
// (In a folder, as the app without a server may be, each path follows the folder's: common/base.ts.)
// Outside the app (Root.tsx): the sign-in page, at any address while nobody is signed in (after signing in, the page of
// that address opens); /setup/admin?token=… (the admin's setup link from the server's log), /login/link?token=… (a
// sign-in link from the command line), /invite?token=… (an admin's invite) and /reset?token=… (an admin's reset link),
// whoever is signed in.
// Opening a page adds a history entry; another day or another tab of Foods or Exercises replaces it (back leaves the page, not the day).
// The server and the service worker answer every such path with index.html (server/platform/client.ts, client/sw.js).
import { useSyncExternalStore } from 'react'
import { isDate } from '../../shared/dates.ts'
import { skillOf } from '../../shared/training/skills/graph.ts'
import { addressOf, pathOf } from '../common/base.ts'

export const tabNames = ['today', 'training', 'history', 'more'] as const
export type Tab = (typeof tabNames)[number]

export const morePageNames = ['plan', 'skills', 'exercises', 'foods', 'profile', 'supplements', 'data', 'settings', 'about', 'account', 'users'] as const
export type MorePageName = (typeof morePageNames)[number]

export const foodsTabNames = ['foods', 'recipes', 'combos'] as const
export type FoodsTab = (typeof foodsTabNames)[number]

export const exercisesTabNames = ['exercises', 'bands', 'gyms', 'equipment'] as const
export type ExercisesTab = (typeof exercisesTabNames)[number]

export type Route = {
  /** A tab of the bottom bar, or the first-run setup. */
  tab: Tab | 'welcome'
  /** The day shown on Today or Training; none: today. */
  date?: string
  /** On Today: with the sheet to add food open, for the meal of the hour. */
  addFood?: boolean
  /** The page behind More. */
  page?: MorePageName
  /** The skill shown on More → Skills (its id); none: the list of them. */
  skill?: string
  /** The tab of More → Foods; none: its first. */
  foodsTab?: FoodsTab
  /** The tab of More → Exercises; none: its first. */
  exercisesTab?: ExercisesTab
  /** On its Gyms tab: with the form for a gym open, if there is none yet. */
  addGym?: boolean
}

const oneOf = <T extends string>(names: readonly T[], value: string | undefined) => names.find((name) => name === value)

/** The route of a URL; an unknown path is Today. */
export function parseRoute(url: { pathname: string; search: string }): Route {
  const [first, second, third] = pathOf(url.pathname).split('/').filter(Boolean)
  const query = new URLSearchParams(url.search)
  const date = query.get('date')
  if (!first || first === 'today' || first === 'index.html') return { tab: 'today', ...(isDate(date) && { date }), ...(query.has('add') && { addFood: true }) }
  if (first === 'training') return isDate(date) ? { tab: 'training', date } : { tab: 'training' }
  if (first === 'history') return { tab: 'history' }
  if (first === 'welcome') return { tab: 'welcome' }
  if (first !== 'more') return { tab: 'today' }
  const page = oneOf(morePageNames, second)
  if (!page) return { tab: 'more' }
  if (page === 'skills') return third && skillOf(third) ? { tab: 'more', page, skill: third } : { tab: 'more', page }
  if (page === 'exercises') {
    const exercisesTab = oneOf(exercisesTabNames, third)
    if (!exercisesTab || exercisesTab === 'exercises') return { tab: 'more', page }
    const addGym = exercisesTab === 'gyms' && query.has('add')
    return { tab: 'more', page, exercisesTab, ...(addGym && { addGym }) }
  }
  const foodsTab = page === 'foods' ? oneOf(foodsTabNames, third) : undefined
  return foodsTab && foodsTab !== 'foods' ? { tab: 'more', page, foodsTab } : { tab: 'more', page }
}

/** The URL of a route (path and query): the inverse of parseRoute. */
export const routeUrl = (route: Route) => addressOf(routePath(route))

function routePath(route: Route): string {
  const query = route.date && (route.tab === 'today' || route.tab === 'training') ? `?date=${route.date}` : ''
  if (route.tab === 'today') return `/${query}${route.addFood ? `${query ? '&' : '?'}add=1` : ''}`
  if (route.tab !== 'more') return `/${route.tab}${query}`
  if (!route.page) return '/more'
  if (route.page === 'skills' && route.skill) return `/more/skills/${route.skill}`
  if (route.page === 'foods' && route.foodsTab && route.foodsTab !== 'foods') return `/more/foods/${route.foodsTab}`
  if (route.page === 'exercises' && route.exercisesTab && route.exercisesTab !== 'exercises')
    return `/more/exercises/${route.exercisesTab}${route.exercisesTab === 'gyms' && route.addGym ? '?add=1' : ''}`
  return `/more/${route.page}`
}

const changed = 'routechange'

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange)
  window.addEventListener(changed, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(changed, onChange)
  }
}

const currentUrl = () => window.location.pathname + window.location.search

/** History entries made by navigate remember the URL before them, so "Back" in the header can step back to it. */
type EntryState = { previous?: string } | null

/** Whether a route is the page that is open, on another day or tab of it, say. */
function isSamePage({ tab, page, skill }: Route) {
  const open = parseRoute(window.location)
  return open.tab === tab && open.page === page && open.skill === skill
}

/** The current entry's state without what its page kept there (training/skills/open-skill.ts), for another page in its place. */
function ownState(): EntryState {
  const previous = (window.history.state as EntryState)?.previous
  return previous === undefined ? null : { previous }
}

/** Opens a route: a new history entry, or with replace the current one changed. The same URL again does nothing. */
export function navigate(route: Route, options: { replace?: boolean } = {}) {
  const url = routeUrl(route)
  const from = currentUrl()
  if (url === from) return
  if (options.replace) window.history.replaceState(isSamePage(route) ? window.history.state : ownState(), '', url)
  else window.history.pushState({ previous: from } satisfies EntryState, '', url)
  window.dispatchEvent(new Event(changed))
}

/**
 * Goes up to a route, e.g. from a page behind More to More: back in the history when that is where the user came
 * from (so the phone's back button does not return to the page), else in place of the current entry. From one skill to
 * the next it is a step back too: the one they came from, not the list.
 */
export function navigateUp(route: Route) {
  const previous = (window.history.state as EntryState)?.previous
  const isSkill = (url: string) => !!parseRoute(new URL(url, window.location.origin)).skill
  if (previous !== undefined && (previous === routeUrl(route) || (isSkill(previous) && isSkill(currentUrl())))) window.history.back()
  else navigate(route, { replace: true })
}

/** The app's path in the current URL. */
export const currentPath = () => pathOf(window.location.pathname)

/** The same (Root.tsx: the pages outside the app); the component renders again when it changes. */
export const usePathname = () => useSyncExternalStore(subscribe, currentPath)

/** The route of the current URL; the component renders again when it changes. */
export function useRoute(): Route {
  const url = useSyncExternalStore(subscribe, currentUrl)
  return parseRoute(new URL(url, window.location.origin))
}
