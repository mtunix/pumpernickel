// The MCP adapter's start, as Claude Code runs it: `node mcp/server.ts`, with PUMPERNICKEL_URL and PUMPERNICKEL_TOKEN
// in the environment (README.md, "Use it with Claude"). It speaks MCP over stdin and stdout; what stops the start goes
// to stderr, and the exit code is 1.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createAdapter } from './adapter.ts'

try {
  const server = await createAdapter(process.env)
  await server.connect(new StdioServerTransport())
} catch (error) {
  console.error(`Pumpernickel MCP: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
