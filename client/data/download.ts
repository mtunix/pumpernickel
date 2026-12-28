// The downloads of More → Data in the app without a server: a link to the API loads nothing there, as the browser asks
// the web server for it, not the app. So the answer is asked for as every other and handed to the browser as a file.
import { send } from '../offline/http.ts'

/** Asks for url and saves the answer as the file it says it is (Content-Disposition). */
export async function saveAnswer(url: string) {
  const answer = await send('GET', url)
  const name = answer.headers.get('Content-Disposition')?.match(/filename="?([^";]+)/)?.[1] ?? url.split('/').at(-1)!
  saveFile(await answer.blob(), name)
}

/** Has the browser save file under name, as a tap on a link to it does. */
export function saveFile(file: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000) // (it is read after the click)
}
