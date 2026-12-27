import { existsSync } from 'node:fs'
import path from 'node:path'
import express, { type Express } from 'express'
import { answerErrors, noSuchApiRoute } from './errors.ts'

/** Vite's /assets/* have the content's hash in their name: a new build gets new names, so they never change. */
const forGood = 'public, max-age=31536000, immutable'
/**
 * Everything else (index.html, sw.js, the manifest, icons, third-party-licenses.txt) keeps its name across builds: the
 * browser and any proxy ask again each time (a 304 with the ETag when unchanged), so a deploy is seen at once.
 */
const askAgain = 'no-cache'

/**
 * The built React app (npm run build) from `dir`. A page's own address (/training, /more/profile, see
 * client/app/router.ts) gets index.html too, so a reload shows that page. Not for a missing file such as an old
 * /assets/*.js: that stays a 404 instead of getting the page as its content. Added after createApp(), so its general
 * rate limit (rate-limit.ts), installed before everything else there, counts these requests too. Last of the whole
 * app, so what nothing answered ends here: an /api route there isn't (first, so that none gets the page), and the
 * errors of these files (errors.ts).
 */
export function serveClient(app: Express, dir: string) {
  app.use('/api', noSuchApiRoute)
  const assets = path.resolve(dir, 'assets') + path.sep
  app.use(
    express.static(dir, {
      setHeaders: (res, file) => res.setHeader('Cache-Control', file.startsWith(assets) ? forGood : askAgain),
    }),
  )
  app.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || path.extname(req.path)) return next()
    res.sendFile('index.html', { root: dir, headers: { 'Cache-Control': askAgain } })
  })
  app.use(answerErrors())
}

/**
 * CLIENT_DIR → where the built app is: unset or blank → dist/ (npm run build's, which need not exist yet: npm run
 * dev:server serves none); else that folder, which must have the build's index.html, so a typo stops the start. A
 * throwaway instance (scripts/dev-instance.ts) serves a build of its own from its data folder.
 */
export function clientDir(value: string | undefined) {
  const dir = value?.trim() ?? ''
  if (dir === '') return 'dist'
  if (!existsSync(path.join(dir, 'index.html')))
    throw new Error(`CLIENT_DIR must be a folder with the built app in it (npm run build), not "${value}": it has no index.html.`)
  return dir
}
