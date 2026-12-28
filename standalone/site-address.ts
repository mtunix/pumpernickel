// Where the app without a server is published: SITE_URL, its whole address, said once. The build takes the folder from
// it (vite.config.ts), and the Site workflow checks that GitHub Pages is at the same address (docs/reference/standalone.md,
// "Publishing").

/** The folder of the address, with a slash at both ends (Vite's base); "/" without an address. */
export function siteFolder(address: string | undefined) {
  if (!address) return '/'
  const url = URL.parse(address)
  // Browsers keep files (and a service worker) for https only, and for this computer.
  if (!url || !(url.protocol === 'https:' || url.hostname === 'localhost') || url.search || url.hash)
    throw new Error(`SITE_URL: ${address} is not the address of a site, as https://pumpernickel.example.com/`)
  return url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`
}
