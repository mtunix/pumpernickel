import pkg from '../../package.json' with { type: 'json' }

/**
 * The version this server runs, shown in More → About (through GET /api/health). A release image is built with
 * APP_VERSION (e.g. 0.1.0, or 0.1.0-edge+0748c39 for dev); a local build or `npm start` has none, and an image
 * built without the build arg has it empty, so both say package.json's version with "-dev": not a release.
 */
export function appVersion(env: NodeJS.ProcessEnv = process.env) {
  const fromEnv = env.APP_VERSION?.trim()
  return fromEnv || `${pkg.version}-dev`
}
