# Playwright browser plugin

Optional plugin for Works that adds browser tools through the official Playwright MCP server (`@playwright/mcp`, Apache-2.0).

Install: Settings > Plugins > Install from folder, choose this folder, review the card (it shows the exact `npx.cmd` command), approve.
The server starts `msedge` headless in an isolated profile (nothing is kept between sessions). Needs Node.js on PATH and network access for the first `npx` download.

Every tool call stays under the normal approval (`trust=ask`). Works never gives the plugin extra permission, and no plugin code runs inside the agent process.
