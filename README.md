# DeepSkills

A local workspace for discovering, inspecting and installing AI agent skills. DeepSkills combines a searchable skill index, curated skillsets, plugin manifests and the public MCP registry in one interface. It also exposes a CLI and a stdio MCP server for agents.

## Run in VS Code

Install Node.js 22.13 or later, open this folder in VS Code and run these commands in the integrated terminal.

```powershell
npm ci
npm run dev
```

Open the Vite URL printed in the terminal, usually http://127.0.0.1:5173. The API runs on port 4173. VS Code tasks are available under **Terminal → Run Task**.

For the built application

```powershell
npm run build
npm start
```

Open http://127.0.0.1:4173. The app runs locally and binds to the loopback interface.

## Using the workspace

- Search the library, filter by category or publisher, and select a skill to inspect its instructions and source revision.
- Save skills with the bookmark button. Install a skill into the configured workspace with the install dialog.
- Skillsets group selected workflows. Plugins show indexed publisher manifests and their associated skills. Full plugin installation uses the publisher's host-specific instructions.
- MCP tools search the public MCP registry live. Connection metadata is displayed for use with a compatible client.
- Manage sources from the sidebar to refresh snapshots. Refreshing can take several minutes for large repositories.

The default install destination is this repository's `.agents/skills`. Set `DEEPSKILLS_WORKSPACE` to target another project.

```powershell
$env:DEEPSKILLS_WORKSPACE = "C:\\Projects\\MyProject"
npm start
```

Existing skill directories are preserved when names collide. Installing copies the complete skill directory from the indexed revision. A bundled metadata snapshot makes browsing available immediately. Full instructions and files are fetched from the publisher when a local snapshot is unavailable.

## CLI

```powershell
npm run cli -- search "frontend design"
npm run cli -- recommend "Create a React dashboard"
npm run cli -- show <skill-id>
npm run cli -- install <skill-id> "C:\\Projects\\MyProject"
npm run cli -- sources
npm run sync -- openai vercel
```

Run `npm run sync` to refresh every configured source. Source definitions live in `server/sources.mjs`. Each indexed record retains its upstream repository, file path and commit revision.

## Agent integration

### Windows one-command connection

After `npm ci`, run this in PowerShell

```powershell
& 'I:\DeepSkills\scripts\Connect-DeepSkills.ps1'
```

Use `-Preview` to see planned changes without writing files.

```powershell
& 'I:\DeepSkills\scripts\Connect-DeepSkills.ps1' -Preview
```

The script detects supported installed apps and existing configuration files. It adds a `deepskills` MCP entry for Claude Desktop, Claude Code, Codex, Cursor, VS Code, VS Code Insiders, Gemini CLI, Cline, Windsurf and OpenCode where detected. Use `-All` to process every supported host, or `-Client 'VS Code','Codex'` to limit setup to named clients. Existing entries are left intact. Existing DeepSkills entries are skipped. Changed files receive timestamped backups. Unreadable configurations are skipped. Restart affected apps after connecting.

Detection covers standard Windows locations and CLI commands. Custom profiles, WSL environments, and other clients may require manual setup. ChatGPT web and other hosted services require a separately hosted connector and the service's own setup flow.

### Local plugin package

```powershell
npm run plugin:package
```

This generates Claude Code and Codex-compatible local plugin manifests and marketplaces under `dist-plugin`. The package points to this workspace's MCP entry, so regenerate it if the workspace moves. For Claude Code, load it with

```powershell
claude --plugin-dir 'I:\DeepSkills\dist-plugin\deepskills'
```

For Codex, add the local marketplace using `codex plugin marketplace add I:\DeepSkills\dist-plugin` and install DeepSkills from the plugin directory. Choose the plugin or the direct MCP connection for a given client to avoid duplicate tools.

The local stdio MCP server exposes `search_skills`, `recommend_skills`, `get_skill`, `list_sources`, `search_plugins` and `search_mcp_registry`. Configure your MCP client to launch Node with the absolute path to `server/mcp-entry.mjs`.

```json
{
  "mcpServers": {
    "deepskills": {
      "command": "node",
      "args": ["I:/DeepSkills/server/mcp-entry.mjs"]
    }
  }
}
```

The exact configuration location depends on the client. The MCP endpoint provides discovery and instruction retrieval. Installation remains an explicit CLI or UI action.

## Architecture

- React and Vite serve the workspace interface.
- Express provides the local HTTP API.
- SQLite FTS5 provides indexed prefix search and ranked recommendations.
- Publisher snapshots and local state live in `.deepskills`. Set `DEEPSKILLS_DATA` to change that directory.
- `catalog/seed.json` contains source metadata and plugin manifests. Upstream instructions remain in their original repositories.
- Source refresh downloads a pinned GitHub archive and indexes skill and plugin metadata.

## Verification

```powershell
npm test
npm run build
node scripts/benchmark.mjs
```

The benchmark measures local search latency after warm-up. It does not establish a 100× improvement over another product. A comparative benchmark would require a defined baseline and equivalent queries.

## Scope

This release targets a single local workspace. Hosted multi-user accounts, publishing, native installation of complete plugins, automatic MCP server configuration and a comparative performance evaluation remain future work. Source availability and licenses are governed by the respective publishers.
