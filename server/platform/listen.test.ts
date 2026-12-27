import express from 'express'
import { createServer, type AddressInfo } from 'node:net'
import { listen, listenAddress, listenPort } from './listen.ts'

test('unset or empty: every interface, as without it', () => {
  expect(listenAddress(undefined)).toBeUndefined()
  expect(listenAddress('')).toBeUndefined()
  expect(listenAddress('  ')).toBeUndefined()
})

test('an IP address: that one', () => {
  for (const address of ['127.0.0.1', '::1', '0.0.0.0', '::', '192.168.1.5']) expect(listenAddress(address)).toBe(address)
  expect(listenAddress(' 127.0.0.1 ')).toBe('127.0.0.1')
})

test('anything else (a typo, a name, a port) stops the start', () => {
  for (const address of ['127.0.0.l', 'localhost', 'pumpernickel', '127.0.0.1:3000', 'http://127.0.0.1'])
    expect(() => listenAddress(address), address).toThrow(`LISTEN_ADDRESS must be an IP address to listen on (127.0.0.1: this machine only), not "${address}".`)
})

test('PORT: 3000 when unset or empty, else 1 to 65535; anything else stops the start', () => {
  for (const unset of [undefined, '', ' ']) expect(listenPort(unset)).toBe(3000)
  expect([listenPort('1'), listenPort(' 8080 '), listenPort('65535')]).toEqual([1, 8080, 65535])
  for (const port of ['abc', '0', '65536', '-1', '80.5', '1e3'])
    expect(() => listenPort(port), port).toThrow(`PORT must be a number from 1 to 65535, not "${port}".`)
})

describe('listening', () => {
  /** A port something else listens on, on every interface. */
  async function busyPort() {
    const other = createServer()
    await new Promise<void>((resolve) => other.listen(0, resolve))
    onTestFinished(() => void other.close())
    return (other.address() as AddressInfo).port
  }
  const closing = (server: { close(done: () => void): unknown }) => onTestFinished(() => new Promise<void>((done) => void server.close(done)))

  test('on 127.0.0.1: there only, the server once it listens', async () => {
    const server = await listen(express(), 0, '127.0.0.1')
    closing(server)
    expect(server.listening).toBe(true)
    expect((server.address() as AddressInfo).address).toBe('127.0.0.1')
  })

  test('a port in use: refused, saying where', async () => {
    const port = await busyPort()
    await expect(listen(express(), port, undefined)).rejects.toThrow(`Can't listen on every interface:${port}: listen EADDRINUSE`)
  })

  test("an address not this machine's: refused, saying which", async () => {
    // 192.0.2.0/24 is for documentation (RFC 5737): no machine has it.
    await expect(listen(express(), 0, '192.0.2.1')).rejects.toThrow("Can't listen on 192.0.2.1:0: listen EADDRNOTAVAIL")
  })
})
