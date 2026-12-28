// Vite plugin: puts the food packs (a folder scripts/food-packs.ts made) beside the app, in foods/, in the build as in
// development. The generic foods' packs (under 1 MB) and whose data it all is are part of the build, so the service
// worker saves them with the app; the products' packs and the list are only copied, for the web server to hand out.
// Without the folder the app has no foods to offer, and says so.
import { createReadStream, cpSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import type { Connect, Plugin } from 'vite'

/** Hands out the packs in folder as a plain web server does: a .gz as the file it is (Vite's own has it unpacked). */
const handOut =
  (folder: string): Connect.SimpleHandleFunction =>
  (request, response) => {
    const file = path.basename(new URL(request.url!, 'http://localhost').pathname)
    if (!existsSync(folder) || !readdirSync(folder).includes(file)) return void response.writeHead(404).end()
    response.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'application/octet-stream')
    response.setHeader('Content-Length', statSync(path.join(folder, file)).size)
    createReadStream(path.join(folder, file)).pipe(response)
  }

export function foodPacksBeside(folder: string): Plugin {
  let out = ''
  let base = '/'
  return {
    name: 'food-packs',
    configResolved(config) {
      base = config.base
      out = path.resolve(config.root, config.build.outDir, 'foods')
    },
    configureServer(server) {
      server.middlewares.use(`${base}foods`, handOut(folder))
    },
    configurePreviewServer(server) {
      server.middlewares.use(`${base}foods`, handOut(out))
    },
    generateBundle() {
      const files = existsSync(folder) ? readdirSync(folder) : []
      for (const file of files.filter((file) => /^(bls|usda)-|^README\.txt$/.test(file)))
        this.emitFile({ type: 'asset', fileName: `foods/${file}`, source: readFileSync(path.join(folder, file)) })
    },
    closeBundle() {
      if (existsSync(folder)) cpSync(folder, out, { recursive: true })
      else this.warn(`No food packs in ${folder} (node scripts/food-packs.ts --out ${path.relative(process.cwd(), folder)}): this build has no foods to offer.`)
    },
  }
}
