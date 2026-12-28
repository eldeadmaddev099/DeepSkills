# DeepSkills

DeepSkills is a local, quality-curated catalog for discovering, fast-reading, inspecting, and installing reusable AI agent skills. It indexes high-quality, deduplicated skills across Claude and 49+ official/trending providers with a local CLI, REST API, `/llms.txt`, and high-speed MCP server built for AI models to read all skills at once.

> Local-first: DeepSkills runs on `127.0.0.1`, keeps source snapshots locally, and never requires a hosted account for catalog search.

## Quick Start

### Requirements

- Windows 10 or 11
- Node.js 22.13 or newer
- PowerShell
- An MCP-compatible AI application, optional

Verify Node.js:

```powershell
node --version
```

### Install and run

```powershell
git clone https://github.com/dhuruv18775-boop/DeepSkills.git
cd DeepSkills
npm ci
npm run dev
```

Open:

- Workspace: http://127.0.0.1:5173
- Local API: http://127.0.0.1:4173

The development command starts both the React interface and local API. Stop it with `Ctrl+C`.

### Production build

```powershell
npm run build
npm start
```

Open http://127.0.0.1:4173.

## Connect AI Applications

From the DeepSkills folder, run:

```powershell
& '.\scripts\Connect-DeepSkills.ps1'
```

The installer detects supported local applications and adds a `deepskills` stdio MCP entry.

Preview every planned change without writing files:

```powershell
& '.\scripts\Connect-DeepSkills.ps1' -Preview
```

Process every supported host:

```powershell
& '.\scripts\Connect-DeepSkills.ps1' -All
```

Limit setup to named clients:

```powershell
& '.\scripts\Connect-DeepSkills.ps1' -Client 'VS Code','Codex','Claude Desktop'
```

Existing MCP entries are preserved. Existing `deepskills` entries are skipped. Changed configuration files receive timestamped backups, and unreadable files are left unchanged. Restart affected applications after setup.

### Supported integrations

- Claude Desktop, including Microsoft Store package installs
- Claude Code
- Codex
- Cursor
- VS Code and VS Code Insiders
- Gemini CLI
- Cline
- Windsurf
- OpenCode

Custom profiles and WSL environments may require manual setup. Hosted web-only AI services need the provider's own remote connector setup.

## Using the Workspace

1. Search the library by skill name, workflow or category.
2. Select a result to inspect instructions and source metadata.
3. Bookmark useful skills.
4. Install a skill into your workspace with the install dialog.
5. Refresh sources to synchronize the latest catalog snapshot.

The default skill destination is `.agents/skills`. Target another project with:

```powershell
$env:DEEPSKILLS_WORKSPACE = 'C:\Projects\MyProject'
npm start
```

## CLI Reference

```powershell
npm run cli -- search "frontend design"
npm run cli -- recommend "Create a React dashboard"
npm run cli -- trending 25
npm run cli -- index --format=micro --tier=S
npm run cli -- pack "Build a Next.js + Supabase app with Stripe"
npm run cli -- batch frontend-design shadcn skill-creator
npm run cli -- show <skill-id-or-name>
npm run cli -- install <skill-id-or-name> "C:\Projects\MyProject"
npm run cli -- install-trending 15 "C:\Projects\MyProject"
npm run cli -- sources
npm run cli -- status
npm run sync -- openai anthropic
npm run catalog:curate
```

CLI data is designed to be scriptable: search, trending, status, and recommendation commands output structured JSON, while `index`, `batch`, and `pack` output token-optimized markdown/text ready for AI models.

Refresh and curate all official providers and top trending repositories (with quality scoring, low-quality filtering, and global deduplication):

```powershell
npm run catalog:curate
npm run catalog:seed
```

Source definitions live in `server/sources.mjs`, quality/deduplication rules live in `server/quality.mjs`, and the fast AI reading engine lives in `server/ai-engine.mjs`.

## MCP Tools & Resources

The local stdio server is `server/mcp-entry.mjs` and exposes fast AI-native tools and resources:

- `read_all_skills_index`: read ALL curated skills in one fast call (`micro`, `catalog-map`, `compact`, `grouped`, `llms`, or `json`)
- `pack_skills_for_task`: one-shot task matcher returning distilled/full instructions for top matching skills + related index in <15ms
- `read_skills_batch`: read up to 50 skills (`distilled`/`full`) or 250 (`digest`) in a single local call
- `get_trending_skills`: top trending high-quality skills ranked by installs
- `search_skills`: search the complete curated catalog with provider, category, tier, and sort filters
- `recommend_skills`: quality-weighted ranking for natural-language tasks
- `get_skill`: read a skill's full `SKILL.md` and metadata by ID or name
- `catalog_status`: exact curated totals, quality tiers (`S`/`A`/`B`), offline cache coverage, and deduplication stats
- `list_sources`: list provider/source snapshot status
- `search_plugins`: search packaged publisher plugins
- `search_mcp_registry`: search the public MCP registry
- `hub_list_servers` / `hub_register_server` / `hub_remove_server`: manage upstream stdio & HTTP MCP servers federated behind this single DeepSkills MCP
- `hub_list_tools`: lazily discover & search tools across all registered upstream MCP servers on demand (zero prompt bloat)
- `hub_call_tool`: execute any tool on any registered upstream MCP server through DeepSkills
- `hub_route_task`: one-shot router combining matching DeepSkills skills + live federated Hub MCP tools

MCP Resources: `deepskills://index/all`, `deepskills://index/map`, `deepskills://index/tier-s`, `deepskills://index/trending`, `deepskills://llms.txt`, and `deepskills://hub/servers`. HTTP endpoints also expose `/llms.txt`, `/api/ai/index`, `/api/ai/batch`, `/api/ai/pack`, and `/api/hub/*`.

### Hosted on Vercel (Global Skill CDN + Remote Streamable HTTP MCP)

When deployed to Vercel, DeepSkills works globally with zero local clone required:

- **One-line Windows PowerShell MCP installer**: `irm https://<your-domain>/install.ps1 | iex`
- **One-line macOS / Linux MCP installer**: `curl -fsSL https://<your-domain>/install.sh | sh`
- **Install any skill from CDN**: `irm "https://<your-domain>/install.ps1?skill=frontend-design" | iex`
- **Install top-15 trending pack**: `irm "https://<your-domain>/install.ps1?trending=15" | iex`
- **Remote Streamable HTTP MCP endpoint**: `https://<your-domain>/api/mcp` (and `/mcp`)
- **Global Edge CDN endpoints**:
  - `/llms.txt` — LLM-optimized full directory
  - `/cdn/index.txt` — Ultra-compact micro index of all curated skills
  - `/cdn/map.txt` — 1k-token provider & category map
  - `/cdn/tier-s.txt` — Premier Tier-S skills index
  - `/cdn/trending.txt` — Top 200 trending skills
  - `/cdn/skills/<name>/SKILL.md` — Edge-cached raw `SKILL.md`
  - `/cdn/skills/<name>/distilled.md` — Edge-cached token-optimized `SKILL.md`

### Use All MCPs Through One MCP (Unified Hub)

Instead of registering dozens of MCP servers in every AI app, import or add your upstream MCP servers into DeepSkills Hub once and keep only `deepskills` connected to Claude, Cursor, Codex, VS Code, or Gemini CLI:

```powershell
npm run cli -- hub import-hosts
npm run cli -- hub add context7 https://mcp.context7.com/mcp
npm run cli -- hub list
npm run cli -- hub tools
```

Generic MCP configuration:

```json
{
  "mcpServers": {
    "deepskills": {
      "command": "C:\\Program Files\\nodejs\\node.exe",
      "args": ["I:/DeepSkills/server/mcp-entry.mjs"]
    }
  }
}
```

Use the absolute workspace path in provider configurations. Installation is an explicit UI or CLI action; MCP discovery does not overwrite project files automatically.

## Plugin Package

Create Claude and Codex-compatible local manifests:

```powershell
npm run plugin:package
```

Output: `dist-plugin`.

Close applications that access the plugin directory if Windows reports an output lock, then regenerate the package.

## Development

```powershell
npm ci
npm test
npm run build
npm run dev
```

Key directories:

- `src/`: React workspace and terminal-compatible UI styles
- `server/`: Express API, catalog, CLI and MCP server
- `scripts/`: host detection, setup, packaging and benchmarks
- `test/`: Node test suite
- `catalog/`: seed metadata and plugin records
- `.agents/skills/deepskills/`: provider-neutral DeepSkills usage skill

Run source synchronization manually:

```powershell
npm run sync
```

Discover public skill repositories:

```powershell
npm run catalog:discover
```

Import validated public `SKILL.md` files from up to 100 repositories:

```powershell
npm run catalog:crawl
```

The crawler de-duplicates entries, validates skill frontmatter, downloads public GitHub archives, and records exact archive/import/error counts.

Set custom data paths:

```powershell
$env:DEEPSKILLS_DATA = 'C:\DeepSkillsData'
$env:DEEPSKILLS_WORKSPACE = 'C:\Projects\MyProject'
```

## Troubleshooting

**Claude does not show DeepSkills**

1. Run `Connect-DeepSkills.ps1` without `-Preview`.
2. Fully quit and reopen Claude Desktop.
3. Check Claude's Developer or Local MCP Servers settings.

**The setup banner wraps**

Wide terminals receive the full ASCII banner. Terminals narrower than 100 columns receive a compact violet wordmark and the same status layout.

**An MCP entry already exists**

The setup intentionally skips existing `deepskills` entries so it does not replace working provider configuration.

**A plugin directory is locked**

Close Claude, VS Code or another client that may hold the `dist-plugin` directory open, then run `npm run plugin:package` again.

**No matching skills appear**

Refresh a source from the workspace sidebar or run:

```powershell
npm run sync
```

## Verification

```powershell
npm test
npm run build
node scripts/benchmark.mjs
```

## Project Scope

DeepSkills provides local discovery and integration for AI agent skills. Hosted accounts, marketplace publishing and automatic remote plugin installation require provider-specific setup and are outside the local setup scope.
