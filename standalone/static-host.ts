// Vite plugin: what a web server would do for the app, put into its files, for hosts that only hand out files.
// - 404.html, the page again: such a host answers with it at an address that is no file (/more/foods), and the app then
//   opens the page of that address. (Once the service worker is there, it answers.)
// - The Content-Security-Policy, in the page: only the app's own code runs, and it reaches nothing but its own files
//   and Open Food Facts. A <meta> can't say who may show the page in a frame. A worker takes its policy from its own
//   file's headers, and such a host sends none: the page's holds for the page.
import type { Plugin } from 'vite'

export const policy = {
  'default-src': ["'none'"],
  // SQLite and the barcode reader are WebAssembly, which counts as made from text.
  'script-src': ["'self'", "'wasm-unsafe-eval'"],
  // The components set styles on their elements (dialogs, charts, drag and drop).
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:', 'blob:'],
  'font-src': ["'self'", 'data:'],
  'connect-src': ["'self'", 'https://world.openfoodfacts.org', 'https://search.openfoodfacts.org'],
  'worker-src': ["'self'"],
  'manifest-src': ["'self'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
}

/** (In the plugins after the service worker's, whose list needs no second copy of the page.) */
export function staticHost(): Plugin {
  return {
    name: 'static-host',
    apply: 'build', // (the development server puts code of its own into the page)
    enforce: 'post',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: Object.entries(policy)
            .map(([what, from]) => `${what} ${from.join(' ')}`)
            .join('; '),
        },
        injectTo: 'head-prepend',
      },
    ],
    generateBundle(_output, bundle) {
      const page = bundle['index.html']
      if (page?.type !== 'asset') return this.error('There is no index.html to make 404.html of.')
      this.emitFile({ type: 'asset', fileName: '404.html', source: page.source })
    },
  }
}
