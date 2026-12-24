// The MCP adapter (docs/reference/code.md, "Code", mcp/): an MCP server whose tools (tools.ts) reach one person's data
// through the server's API (api.ts), configured from the environment:
// - PUMPERNICKEL_URL (needed): the address the app is opened at, http or https.
// - PUMPERNICKEL_TOKEN (optional): a personal API token. With one, the start asks GET /api/me/token what it may do: a
//   read token gets only the reading tools; a refused one stops the start. Without one (a server with AUTH=none)
//   every tool, once GET /api/me answers: a server that wants a token (401) stops the start.
// What stops the start is thrown as an Error whose message says what to do (server.ts prints it); none shows the token.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import pkg from '../package.json' with { type: 'json' }
import { ApiError, createApi, type Api } from './api.ts'
import { callTool, tools } from './tools.ts'

const example = 'https://pumpernickel.example.com'

/** PUMPERNICKEL_URL as the API's base: http or https, without a trailing slash (a path, behind a proxy, is kept). */
function baseUrlOf(value: string | undefined) {
  if (!value?.trim()) throw new Error(`PUMPERNICKEL_URL is not set: the address you open Pumpernickel at, e.g. ${example}.`)
  let url: URL | undefined
  try {
    url = new URL(value.trim())
  } catch {
    // below
  }
  if (!url || !['http:', 'https:'].includes(url.protocol))
    throw new Error(`PUMPERNICKEL_URL must be the address you open Pumpernickel at, e.g. ${example}, not "${value}".`)
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

/** What the token may do (its scope: read or write), asked of the server; a refusal stops the start. */
async function scopeOf(api: Api, url: string) {
  try {
    return ((await api.get('/api/me/token')) as { scope?: unknown }).scope
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 401)
      throw new Error(`PUMPERNICKEL_TOKEN was refused by ${url} (401: ${error.detail}). Make a new token (node server/cli.ts api-token …) and set it.`, {
        cause: error,
      })
    if (error.status === 404)
      throw new Error(
        `${url} takes no API tokens (GET /api/me/token answered 404: ${error.detail}): it runs with AUTH=none or header, or is older. With AUTH=none, leave PUMPERNICKEL_TOKEN out.`,
        { cause: error },
      )
    throw new Error(`Could not ask ${url} what PUMPERNICKEL_TOKEN may do: ${error.message}`, { cause: error })
  }
}

/** Without a token: that the server takes none (AUTH=none), asked of it; one that wants a token stops the start. */
async function noTokenNeeded(api: Api, url: string) {
  try {
    await api.get('/api/me')
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 401)
      throw new Error(
        `${url} needs an API token (GET /api/me answered 401: ${error.detail}): make one with node server/cli.ts api-token <username> <read|write> <name> and set PUMPERNICKEL_TOKEN.`,
        { cause: error },
      )
    throw new Error(`Could not ask ${url} who you are: ${error.message}`, { cause: error })
  }
}

/** The MCP server for env (PUMPERNICKEL_URL, PUMPERNICKEL_TOKEN), with the tools its token may use; not connected yet. */
export async function createAdapter(env: Record<string, string | undefined>, fetch: typeof globalThis.fetch = globalThis.fetch) {
  const url = baseUrlOf(env.PUMPERNICKEL_URL)
  const token = env.PUMPERNICKEL_TOKEN?.trim() || undefined
  const api = createApi({ url, token, fetch })
  if (!token) await noTokenNeeded(api, url)
  const everything = !token || (await scopeOf(api, url)) === 'write'
  const server = new McpServer({ name: 'pumpernickel', version: pkg.version })
  for (const tool of tools) {
    if (!everything && !tool.annotations.readOnlyHint) continue
    const { name, description, inputSchema, annotations } = tool
    server.registerTool(name, { description, inputSchema, annotations }, (input) => callTool(tool, input, api))
  }
  return server
}
