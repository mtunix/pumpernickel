// How the app looks: the colour theme (More → Settings, client/themes/) and light or dark as the phone is. Like the
// units, the theme is kept in localStorage for the first render (also offline), as the person's own and as the device's
// last (the sign-in page's: person.ts), and loaded from the server once per start (app/app-settings.ts), as it may have
// been changed on another phone.
import { useSyncExternalStore } from 'react'
import { defaultThemeId, isThemeId } from '../../shared/theme.ts'
import { getPersonal, setPersonal, storage } from './person.ts'
import { type Theme, themeById, themeCss } from '../themes/index.ts'

const storageKey = 'theme'
const changed = new Set<() => void>()

/** The active person's kept on this device, else the device's last (nobody signed in), else the default. */
export function storedThemeId(): string {
  const value = getPersonal(storageKey) ?? storage.get(storageKey)
  return isThemeId(value) ? value : defaultThemeId
}

let current = storedThemeId()

/** The id of the chosen theme (it may name a theme this build does not have: then the default is shown). */
export const getThemeId = () => current

/** Shows the app in this theme from now on (and after the next start). Saving it is the caller's. */
export function setThemeId(id: string) {
  setPersonal(storageKey, id)
  storage.set(storageKey, id)
  if (id === current) return
  current = id
  paint()
  for (const onChange of changed) onChange()
}

function subscribe(onChange: () => void) {
  changed.add(onChange)
  return () => changed.delete(onChange)
}

/** The id of the chosen theme; the component renders again when it changes. */
export const useThemeId = () => useSyncExternalStore(subscribe, getThemeId)

/** The phone's light/dark setting (none in a browser without matchMedia, e.g. the tests' jsdom: light). */
const darkMode = (): MediaQueryList | undefined => window.matchMedia?.('(prefers-color-scheme: dark)')

/** Whether the phone is in dark mode; the component renders again when it changes. */
export const useDarkMode = () =>
  useSyncExternalStore(
    (onChange) => {
      const query = darkMode()
      query?.addEventListener('change', onChange)
      return () => query?.removeEventListener('change', onChange)
    },
    () => darkMode()?.matches ?? false,
  )

/** Puts the chosen theme's colours on the page, and the browser's bar colour (theme-color) to its backgrounds. */
function paint() {
  const theme: Theme = themeById(current)
  let style = document.getElementById('theme-colors')
  if (!style) {
    style = document.createElement('style')
    style.id = 'theme-colors'
    document.head.append(style)
  }
  style.textContent = themeCss(theme)
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
    meta.content = meta.media.includes('dark') ? theme.dark.background : theme.light.background
}

/** Shows the theme and follows the phone's light/dark setting (the "dark" class switches to the dark colours). */
export function startTheme() {
  paint()
  const query = darkMode()
  const applyMode = () => document.documentElement.classList.toggle('dark', query?.matches ?? false)
  applyMode()
  query?.addEventListener('change', applyMode)
}
