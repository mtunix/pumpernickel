// The one name in front of everything this app keeps or holds in the browser: keys, databases, caches, folders, locks,
// channels (docs/reference/standalone.md, "Names"). Its address may be shared with other sites, and then all of that is.
// The client's names get it from the build (vite.config.ts, client/common/own-names.ts), standalone/'s own from here.
// Never changed once people have data under it.
export const names = 'pumpernickel-'
