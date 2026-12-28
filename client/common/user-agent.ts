// A device's name from its browser's User-Agent, short: "Firefox on Android" (More → Account, the signed-in devices).
// Only the common browsers and systems are told apart; anything else shows its User-Agent cut short.

const systems: [RegExp, string][] = [
  [/Android/, 'Android'],
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/CrOS/, 'ChromeOS'],
  [/Windows/, 'Windows'],
  [/Macintosh|Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
]

// In this order: most browsers also say "Chrome" and "Safari".
const browsers: [RegExp, string][] = [
  [/EdgA?\/|EdgiOS\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
]

const find = (list: [RegExp, string][], userAgent: string) => list.find(([pattern]) => pattern.test(userAgent))?.[1]

/**
 * Whether the page is in Safari on an iPhone or iPad, not opened from the home screen. (An iPad says it is a Mac, which
 * has no touch screen; every other browser there says Safari too, and its own name.)
 */
export function inMobileSafari({ userAgent, maxTouchPoints = 0, standalone }: { userAgent: string; maxTouchPoints?: number; standalone?: boolean }) {
  const { browser, system } = deviceOf(userAgent)
  return browser === 'Safari' && !standalone && (system === 'iPhone' || system === 'iPad' || (system === 'macOS' && maxTouchPoints > 1))
}

/** The browser and system of a User-Agent, each undefined when unknown. */
export function deviceOf(userAgent: string) {
  return { browser: find(browsers, userAgent), system: find(systems, userAgent) }
}
