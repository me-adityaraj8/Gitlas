/** How each AI app is told about Gitlas's MCP server. */

export type McpApp = {
  id: string
  name: string
  /** Where the text below goes. */
  where: string
  /** The command or settings to copy. */
  setup: (url: string, key: string) => string
}

// JSON settings ko padhne layak indentation ke saath likhta hai, kyunki log ise apni file mein
// paste karte hain.
function json(value: object): string {
  return JSON.stringify(value, null, 2)
}

// Har app apni settings alag jagah aur thode alag roop mein rakhti hai; panel ke tabs isi list se
// bante hain. Nayi app jodni ho toh bas yahan ek entry.
export const MCP_APPS: McpApp[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    where: 'Run this once in a terminal.',
    setup: (url, key) =>
      `claude mcp add --transport http --scope user gitlas ${url} --header "Authorization: Bearer ${key}"`,
  },
  {
    id: 'cursor',
    name: 'Cursor',
    where: 'Add this to ~/.cursor/mcp.json.',
    setup: (url, key) =>
      json({ mcpServers: { gitlas: { url, headers: { Authorization: `Bearer ${key}` } } } }),
  },
  {
    id: 'vs-code',
    name: 'VS Code',
    where: 'Add this to ~/.copilot/mcp-config.json. Copilot reads it in VS Code and in its CLI.',
    setup: (url, key) =>
      json({
        mcpServers: {
          gitlas: { type: 'http', url, headers: { Authorization: `Bearer ${key}` }, tools: ['*'] },
        },
      }),
  },
  {
    id: 'codex',
    name: 'Codex',
    where: 'Add this to ~/.codex/config.toml.',
    setup: (url, key) =>
      `[mcp_servers.gitlas]\nurl = "${url}"\nhttp_headers = { "Authorization" = "Bearer ${key}" }`,
  },
  {
    id: 'other',
    name: 'Other',
    where:
      'Any app that takes a server address and a header can connect. Apps that only offer a sign-in window, such as claude.ai on the web, can’t yet.',
    setup: (url, key) => `${url}\nAuthorization: Bearer ${key}`,
  },
]
