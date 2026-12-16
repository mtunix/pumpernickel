import path from 'node:path'
import express, { type Express } from 'express'

/**
 * The built React app (npm run build) from `dir`. A page's own address (/training, /more/profile, see client/router.ts)
 * gets index.html too, so a reload shows that page. Not for /api, and not for a missing file such as an old
 * /assets/*.js: those stay 404 instead of getting the page as their content. Added after createApp(), so its general
 * rate limit (rate-limit.ts), installed before everything else there, counts these requests too.
 */
export function serveClient(app: Express, dir: string) {
  app.use(express.static(dir))
  app.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api/') || path.extname(req.path)) return next()
    res.sendFile('index.html', { root: dir })
  })
}
