import type { Server } from 'node:http'
import { isIP } from 'node:net'
import type { Express } from 'express'

/**
 * LISTEN_ADDRESS → the address the server listens on: unset or empty → every interface (as before there was
 * LISTEN_ADDRESS; the image needs it, Docker maps the port); else an IP address, e.g. 127.0.0.1 for this machine only.
 * A name is refused, not looked up: one name can stand for several addresses, and a typo should stop the start. (A
 * name of our own: the usual one is exported by shells and CI systems, holding the machine's name.)
 */
export function listenAddress(value: string | undefined): string | undefined {
  const text = value?.trim() ?? ''
  if (text === '') return undefined
  if (!isIP(text)) throw new Error(`LISTEN_ADDRESS must be an IP address to listen on (127.0.0.1: this machine only), not "${value}".`)
  return text
}

/** PORT → the port the server listens on: unset or empty → 3000; else 1 to 65535. */
export function listenPort(value: string | undefined) {
  const text = value?.trim() || '3000'
  const port = /^\d+$/.test(text) ? Number(text) : 0
  if (port < 1 || port > 65535) throw new Error(`PORT must be a number from 1 to 65535, not "${value}".`)
  return port
}

/**
 * Starts app listening on port of address (none: every interface); the server, once it listens. Refused, saying where,
 * when it can't: the port in use, or an address not this machine's (Express hands the error to the callback).
 */
export function listen(app: Express, port: number, address: string | undefined) {
  return new Promise<Server>((resolve, reject) => {
    const where = `${address === undefined ? 'every interface' : isIP(address) === 6 ? `[${address}]` : address}:${port}`
    const listening = (error?: Error) => (error ? reject(new Error(`Can't listen on ${where}: ${error.message}`)) : resolve(server))
    const server = address ? app.listen(port, address, listening) : app.listen(port, listening)
  })
}
