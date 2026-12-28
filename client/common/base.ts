// Where the app is: at the root of its address (every server's), or in a folder, as the app without a server on GitHub
// Pages (Vite's --base: /pumpernickel/). The router and the links to the app's own files go through here; the paths in
// between ("/more/foods") say nothing of it.

/** "/", or the folder with a slash at both ends. */
const base = () => import.meta.env.BASE_URL

/** The address of one of the app's own files (client/public/ and what the build adds): "icons/icon.svg". */
export const fileUrl = (file: string) => base() + file

/** A path of the app ("/more/foods?x=1") as an address of this site. */
export const addressOf = (path: string) => base() + path.slice(1)

/** The path of the app a pathname stands for: the inverse of addressOf. */
export function pathOf(pathname: string) {
  const folder = base().slice(0, -1)
  if (pathname === folder) return '/'
  return pathname.startsWith(`${folder}/`) ? pathname.slice(folder.length) : pathname
}
