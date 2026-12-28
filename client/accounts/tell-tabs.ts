// How the app's open tabs hear that the device shows someone else's data now (account.ts), a restored backup's included
// (standalone/serve.ts says so from its worker): a bare message, no id and no data.
export const accountChannel = 'pumpernickel-account'
export const personChanged = { type: 'changed' }
