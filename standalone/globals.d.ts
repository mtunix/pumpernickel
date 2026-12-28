// Values Vite writes into the build besides the client's (standalone/vite.config.ts → define).

/** The version of the app (server/platform/version.ts), as GET /api/health answers it. */
declare const __APP_VERSION__: string

/** When this build's code was made (seconds): of two builds open at once, the higher is the newer (tabs.ts). */
declare const __BUILD__: number
