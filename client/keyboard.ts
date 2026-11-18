/**
 * Marks <html data-keyboard> while a phone's on-screen keyboard is open, for styles.css: the bottom tab bar steps
 * aside and a form's submit row (.keyboard-bar) sits right above the keyboard.
 *
 * index.html asks for `interactive-widget=resizes-content`, so the keyboard shrinks the window (sheets end at its
 * top instead of behind it); a window much lower than the tallest one seen at this width means a keyboard.
 * Only on touch screens: a desktop window made smaller is not a keyboard.
 */
export function watchKeyboard() {
  if (!window.matchMedia?.('(pointer: coarse)').matches) return
  let width = window.innerWidth
  let tallest = window.innerHeight
  const update = () => {
    if (window.innerWidth !== width) {
      width = window.innerWidth // turned: start over
      tallest = window.innerHeight
    }
    tallest = Math.max(tallest, window.innerHeight)
    document.documentElement.toggleAttribute('data-keyboard', window.innerHeight < tallest - 150)
  }
  window.addEventListener('resize', update)
  update()
}
