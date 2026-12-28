// What a name of something kept in the browser is in this build. A server's app has an address of its own and keeps its
// short names (people have data under them). The app without a server may share its address, and so the browser's storage,
// with other sites: there each gets the app's name in front (standalone/names.ts; docs/reference/standalone.md, "Names").
// A name that says pumpernickel- in both builds needs none.

/** name, as this build keeps it. */
export const ownName = (name: string) => __OWN_NAMES__ + name
