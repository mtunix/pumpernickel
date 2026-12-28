// Values Vite writes into the build (vite.config.ts → define).

/** The app's source repository (package.json → repository.url), linked from More → About. */
declare const __SOURCE_URL__: string

/** Whether the build is the app without a server (standalone/vite.config.ts); false in the app a server serves. */
declare const __STANDALONE__: boolean
