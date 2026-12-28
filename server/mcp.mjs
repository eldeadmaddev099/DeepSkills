// Local stdio MCP endpoint. Protocol messages are newline-delimited JSON-RPC.
import readline from 'node:readline';
import {
  search,
  recommend,
  getSkill,
  skillContent,
  stats,
  db,
  aiIndex,
  aiBatch,
  aiPack,
  trendingSkills,
} from './catalog.mjs';
import { listPlugins } from './plugins.mjs';
import { searchTools } from './registry.mjs';
import { mcpHub } from './mcp-hub.mjs';

const tools = [
  {
    name: 'read_all_skills_index',
    description: 'DeepSkills: Read ALL curated high-quality skills in ONE fast call. Returns an ultra-compact token-efficient index of the entire deduplicated catalog (or filtered by tier/provider/category/trending) so AI models can scan every available skill at once.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['micro', 'catalog-map', 'compact', 'grouped', 'llms', 'json'], description: 'micro (default, ultra-low tokens so ALL skills fit in one call), catalog-map (~1k token provider/category map), compact, grouped, llms (llms.txt), or json.' },
        category: { type: 'string' },
        provider: { type: 'string', description: 'Provider name e.g. Claude, OpenAI, Google, Microsoft, Vercel, Cloudflare, AWS, Supabase, Stripe.' },
        tier: { type: 'string', enum: ['S', 'A', 'B'], description: 'Filter by quality tier (S = 89-100 elite premier, A = 80-88 high quality, B = 68-79 curated).' },
        minQuality: { type: 'number', minimum: 0, maximum: 100 },
        trendingOnly: { type: 'boolean' },
        verifiedOnly: { type: 'boolean' },
        limit: { type: 'number', minimum: 1, maximum: 5000 },
        offset: { type: 'number', minimum: 0 },
      },
    },
  },
  {
    name: 'pack_skills_for_task',
    description: 'DeepSkills: FASTEST single-call multi-topic workflow for AI agents. Given a natural-language task, covers every mentioned technology/framework with its best matching high-quality skills and returns distilled/full instructions plus 15 related index entries.',
    inputSchema: {
      type: 'object',
      properties: {
        task: { type: 'string', description: 'The user task or engineering goal.' },
        topK: { type: 'number', minimum: 1, maximum: 20, description: 'Number of top skills to load full/distilled instructions for (default 5).' },
        indexCount: { type: 'number', minimum: 0, maximum: 100, description: 'Additional related skills to include as 1-line index entries (default 15).' },
        mode: { type: 'string', enum: ['distilled', 'full'], description: 'distilled (default, 30-50% fewer tokens, full instructions kept) or full (raw SKILL.md).' },
        maxTokens: { type: 'number', minimum: 1000, maximum: 120000, description: 'Token budget for the returned pack (default 14000).' },
      },
      required: ['task'],
    },
  },
  {
    name: 'read_skills_batch',
    description: 'Read multiple skills at once (up to 50 full/distilled or 250 digests) in ONE fast local call by skill IDs, skill names/slugs, category, or provider.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Skill IDs to load.' },
        names: { type: 'array', items: { type: 'string' }, description: 'Skill names or slugs (e.g. ["frontend-design", "agent-browser"]).' },
        category: { type: 'string' },
        provider: { type: 'string' },
        mode: { type: 'string', enum: ['distilled', 'full', 'digest'], description: 'distilled (default), full (raw SKILL.md), or digest (ultra-short summary).' },
        maxTokens: { type: 'number', minimum: 1000, maximum: 150000, description: 'Total token budget across the batch (default 32000).' },
        limit: { type: 'number', minimum: 1, maximum: 250 },
      },
    },
  },
  {
    name: 'get_trending_skills',
    description: 'List the highest-quality trending skills ranked by community installs across Claude and all major providers.',
    inputSchema: {
      type: 'object',
      properties: {
        provider: { type: 'string' },
        category: { type: 'string' },
        limit: { type: 'number', minimum: 1, maximum: 200 },
      },
    },
  },
  {
    name: 'recommend_skills',
    description: 'Rank relevant high-quality skills from the complete DeepSkills catalog for a natural-language task. Use read_skills_batch or get_skill to open results, or pack_skills_for_task for one-shot loading.',
    inputSchema: { type: 'object', properties: { task: { type: 'string' }, limit: { type: 'number', minimum: 1, maximum: 40 } }, required: ['task'] },
  },
  {
    name: 'search_skills',
    description: 'DeepSkills: Search the complete local DeepSkills catalog by name, topic, category, provider, or quality tier. Results prioritize high-quality, verified, deduplicated skills.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        category: { type: 'string' },
        provider: { type: 'string' },
        tier: { type: 'string', enum: ['S', 'A', 'B'] },
        trendingOnly: { type: 'boolean' },
        sort: { type: 'string', enum: ['featured', 'trending', 'quality', 'name'] },
        limit: { type: 'number', minimum: 1, maximum: 100 },
        offset: { type: 'number', minimum: 0 },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_skill',
    description: 'Open the complete SKILL.md instructions and quality/source metadata for any indexed skill ID or name.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Skill ID or exact skill name/slug.' } }, required: ['id'] },
  },
  {
    name: 'catalog_status',
    description: 'Return exact total curated catalog count, quality tiers, provider coverage, offline cache coverage, deduplication stats, and MCP Hub server count.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_sources',
    description: 'List indexed skill sources, providers, and snapshot status, including exact indexed counts.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'search_plugins',
    description: 'DeepSkills: Search DeepSkills indexed plugin manifests across Claude, Codex, and official publishers.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  },
  {
    name: 'search_mcp_registry',
    description: 'DeepSkills: Search the public MCP server registry (registry.modelcontextprotocol.io) to discover external MCP servers you can register into DeepSkills Hub.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  },
  // Unified MCP Hub Gateway Tools — Use ALL MCP servers through ONE DeepSkills MCP
  {
    name: 'hub_list_servers',
    description: 'List all upstream MCP servers connected through the DeepSkills Unified MCP Hub (optionally scanning local Claude/Cursor/VS Code/Codex/Gemini host configs).',
    inputSchema: {
      type: 'object',
      properties: {
        scanHostConfigs: { type: 'boolean', description: 'Also list MCP servers discovered in local host configs that can be imported.' },
      },
    },
  },
  {
    name: 'hub_register_server',
    description: 'Register an upstream stdio or HTTP MCP server inside DeepSkills Hub so AI agents can discover and invoke its tools through this single DeepSkills MCP.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Short server ID (e.g. "github", "context7", "postgres").' },
        command: { type: 'string', description: 'Executable for stdio MCP servers (e.g. "npx", "node").' },
        args: { type: 'array', items: { type: 'string' }, description: 'CLI args for stdio MCP server.' },
        env: { type: 'object', description: 'Optional environment variables for stdio server.' },
        url: { type: 'string', description: 'Endpoint URL for Streamable HTTP MCP servers.' },
        headers: { type: 'object', description: 'Optional HTTP headers.' },
        description: { type: 'string' },
      },
      required: ['name'],
    },
  },
  {
    name: 'hub_remove_server',
    description: 'Unregister and disconnect an upstream MCP server from DeepSkills Hub.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
    },
  },
  {
    name: 'hub_list_tools',
    description: 'Lazily discover and search tools across one or ALL upstream MCP servers connected to DeepSkills Hub without bloating the base system prompt.',
    inputSchema: {
      type: 'object',
      properties: {
        server: { type: 'string', description: 'Optional specific hub server name; omit to inspect all registered servers.' },
        query: { type: 'string', description: 'Optional filter keyword across server/tool name and description.' },
        refresh: { type: 'boolean', description: 'Force refresh cached tool list from upstream server.' },
      },
    },
  },
  {
    name: 'hub_call_tool',
    description: 'Invoke ANY tool on ANY upstream MCP server registered in DeepSkills Hub right through this single DeepSkills MCP connection.',
    inputSchema: {
      type: 'object',
      properties: {
        server: { type: 'string', description: 'Registered hub server name (from hub_list_servers).' },
        tool: { type: 'string', description: 'Tool name exposed by that server (from hub_list_tools).' },
        arguments: { type: 'object', description: 'Arguments object to forward to the upstream MCP tool.' },
      },
      required: ['server', 'tool'],
    },
  },
  {
    name: 'hub_route_task',
    description: 'One-shot unified router: given a natural-language task, returns matching DeepSkills skills + matching live Hub MCP tools ready for hub_call_tool (+ optional public MCP registry suggestions).',
    inputSchema: {
      type: 'object',
      properties: {
        task: { type: 'string', description: 'Natural-language task to solve.' },
        includeRegistry: { type: 'boolean', description: 'Also query public MCP registry if no local hub tools match (default false).' },
        topSkills: { type: 'number', minimum: 1, maximum: 10 },
      },
      required: ['task'],
    },
  },
];

const resources = [
  { uri: 'deepskills://index/all', name: 'DeepSkills Complete Micro Index', description: 'Ultra-compact index of every curated high-quality skill in DeepSkills (~18 tok/skill).', mimeType: 'text/plain' },
  { uri: 'deepskills://index/map', name: 'DeepSkills Catalog Map', description: '1k-token overview map of all providers, categories, and top skills.', mimeType: 'text/plain' },
  { uri: 'deepskills://index/tier-s', name: 'DeepSkills Tier-S Premier Skills', description: 'Compact index of elite Tier-S (89-100 score) official & trending skills.', mimeType: 'text/plain' },
  { uri: 'deepskills://index/trending', name: 'DeepSkills Trending Skills Index', description: 'Compact index of top trending high-install skills across all providers.', mimeType: 'text/plain' },
  { uri: 'deepskills://llms.txt', name: 'DeepSkills llms.txt', description: 'LLM-optimized markdown directory of all indexed skills grouped by category.', mimeType: 'text/markdown' },
  { uri: 'deepskills://hub/servers', name: 'DeepSkills Unified MCP Hub Servers', description: 'JSON list of upstream MCP servers federated behind this single DeepSkills MCP.', mimeType: 'application/json' },
];

async function handle(msg) {
  if (msg.id === undefined) return;
  let result;
  try {
    if (msg.method === 'initialize') {
      result = {
        protocolVersion: ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'].includes(msg.params?.protocolVersion)
          ? msg.params.protocolVersion
          : '2025-06-18',
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'deepskills', version: '2.3.0' },
      };
    } else if (msg.method === 'ping') {
      result = {};
    } else if (msg.method === 'tools/list') {
      result = { tools };
    } else if (msg.method === 'resources/list') {
      result = { resources };
    } else if (msg.method === 'resources/read') {
      const uri = String(msg.params?.uri || '');
      let data;
      let mimeType = 'text/plain';
      if (uri === 'deepskills://index/all') data = aiIndex({ format: 'micro' }).text;
      else if (uri === 'deepskills://index/map') data = aiIndex({ format: 'catalog-map' }).text;
      else if (uri === 'deepskills://index/tier-s') data = aiIndex({ format: 'compact', tier: 'S' }).text;
      else if (uri === 'deepskills://index/trending') data = aiIndex({ format: 'compact', trendingOnly: true }).text;
      else if (uri === 'deepskills://llms.txt') { data = aiIndex({ format: 'llms' }).text; mimeType = 'text/markdown'; }
      else if (uri === 'deepskills://hub/servers') { data = JSON.stringify(await mcpHub.listServers(), null, 2); mimeType = 'application/json'; }
      else throw new Error('Unknown resource URI');
      result = { contents: [{ uri, mimeType, text: data }] };
    } else if (msg.method === 'tools/call') {
      const a = msg.params?.arguments || {};
      const name = msg.params?.name;

      if (name === 'read_all_skills_index') {
        const format = String(a.format || 'micro');
        const idx = aiIndex({
          format,
          category: String(a.category || ''),
          provider: String(a.provider || ''),
          tier: String(a.tier || ''),
          minQuality: Number(a.minQuality) || 0,
          trendingOnly: Boolean(a.trendingOnly),
          verifiedOnly: Boolean(a.verifiedOnly),
          limit: Number(a.limit) || 0,
          offset: Number(a.offset) || 0,
        });
        const text = format === 'json'
          ? JSON.stringify(idx)
          : `${idx.text}\n\n# Meta: returned=${idx.returned}/${idx.totalMatching} catalogTotal=${idx.catalogTotal} tokens~${idx.estimatedTokens} elapsed=${idx.elapsedMs}ms`;
        result = { content: [{ type: 'text', text }] };
      } else if (name === 'pack_skills_for_task') {
        const packed = await aiPack({
          task: String(a.task || ''),
          topK: Number(a.topK) || 5,
          indexCount: a.indexCount !== undefined ? Number(a.indexCount) : 15,
          mode: String(a.mode || 'distilled'),
          maxTokens: Number(a.maxTokens) || 14000,
        });
        result = { content: [{ type: 'text', text: `${packed.pack}\n\n# Meta: loaded=${packed.loadedCount} related=${packed.relatedCount} catalogTotal=${packed.catalogTotal} tokens~${packed.estimatedTokens} elapsed=${packed.elapsedMs}ms` }] };
      } else if (name === 'read_skills_batch') {
        const batch = await aiBatch({
          ids: Array.isArray(a.ids) ? a.ids : [],
          names: Array.isArray(a.names) ? a.names : [],
          category: String(a.category || ''),
          provider: String(a.provider || ''),
          mode: String(a.mode || 'distilled'),
          maxTokens: Number(a.maxTokens) || 32000,
          limit: Number(a.limit) || 25,
        });
        result = { content: [{ type: 'text', text: `${batch.bundle}\n\n# Meta: count=${batch.count} mode=${batch.mode} tokens~${batch.estimatedTokens} elapsed=${batch.elapsedMs}ms` }] };
      } else {
        let value;
        if (name === 'get_trending_skills') {
          const items = trendingSkills({ provider: String(a.provider || ''), category: String(a.category || ''), limit: Number(a.limit) || 30 });
          value = { catalogTotal: stats().total, returned: items.length, items };
        } else if (name === 'search_plugins') {
          value = listPlugins(db, String(a.query || '')).slice(0, 50);
        } else if (name === 'search_mcp_registry') {
          value = await searchTools(String(a.query || ''));
        } else if (name === 'recommend_skills') {
          const items = recommend(a.task, Number(a.limit) || 20);
          value = { task: String(a.task || ''), catalogTotal: stats().total, returned: items.length, items };
        } else if (name === 'search_skills') {
          const limit = Math.min(100, Math.max(1, Number(a.limit) || 20));
          const offset = Math.max(0, Number(a.offset) || 0);
          const found = search({
            q: String(a.query || ''),
            category: String(a.category || ''),
            provider: String(a.provider || ''),
            tier: String(a.tier || ''),
            trending: Boolean(a.trendingOnly),
            sort: String(a.sort || 'featured'),
            limit,
            offset,
          });
          value = { query: String(a.query || ''), catalogTotal: stats().total, matched: found.total, returned: found.items.length, offset, limit, items: found.items };
        } else if (name === 'get_skill') {
          const s = getSkill(String(a.id || ''));
          if (!s) throw new Error('Skill not found');
          value = { ...s, content: await skillContent(s) };
        } else if (name === 'list_sources') {
          value = stats();
        } else if (name === 'catalog_status') {
          const s = stats();
          const hub = await mcpHub.listServers();
          value = {
            serverName: 'deepskills',
            serverVersion: '2.3.0',
            transport: 'local-stdio',
            exposedTools: tools.map(t => t.name),
            total: s.total,
            cachedLocally: s.cachedLocally,
            verifiedCount: s.verifiedCount,
            trendingCount: s.trendingCount,
            avgQuality: s.avgQuality,
            tiers: s.tiers,
            providers: s.providers,
            categories: s.categories,
            curation: s.curation,
            mcpHubServers: hub.registeredCount,
            fastReadTools: ['read_all_skills_index', 'pack_skills_for_task', 'read_skills_batch', 'get_trending_skills'],
            mcpHubTools: ['hub_list_servers', 'hub_register_server', 'hub_remove_server', 'hub_list_tools', 'hub_call_tool', 'hub_route_task'],
            snapshotScope: `Connected via local-stdio v2.3.0. All ${s.total} curated high-quality skills are indexed (${s.cachedLocally}/${s.total} cached offline) and ${hub.registeredCount} upstream MCP server(s) are federated via DeepSkills Unified MCP Hub.`,
          };
        } else if (name === 'hub_list_servers') {
          value = await mcpHub.listServers({ scanHostConfigs: Boolean(a.scanHostConfigs) });
        } else if (name === 'hub_register_server') {
          value = await mcpHub.registerServer(a);
        } else if (name === 'hub_remove_server') {
          value = await mcpHub.removeServer(String(a.name || ''));
        } else if (name === 'hub_list_tools') {
          value = await mcpHub.listTools({
            server: String(a.server || ''),
            query: String(a.query || ''),
            refresh: Boolean(a.refresh),
          });
        } else if (name === 'hub_call_tool') {
          value = await mcpHub.callTool({
            server: String(a.server || ''),
            tool: String(a.tool || ''),
            arguments: a.arguments || {},
          });
        } else if (name === 'hub_route_task') {
          const task = String(a.task || '');
          const skills = recommend(task, Number(a.topSkills) || 5).map(s => ({
            id: s.id, name: s.name, provider: s.provider, category: s.category,
            qualityScore: s.quality_score, qualityTier: s.quality_tier, digest: s.digest,
          }));
          const tokens = [...new Set(task.toLowerCase().match(/[a-z0-9]{2,}/g) || [])];
          const allHub = await mcpHub.listTools({});
          const matchedHubTools = allHub.tools
            .map(t => {
              const hay = `${t.server} ${t.name} ${t.description}`.toLowerCase();
              const hits = tokens.filter(tok => hay.includes(tok)).length;
              return { ...t, relevance: hits };
            })
            .filter(t => t.relevance > 0)
            .sort((a, b) => b.relevance - a.relevance)
            .slice(0, 15);
          let registrySuggestions = [];
          if (a.includeRegistry && matchedHubTools.length === 0 && tokens.length) {
            try {
              const reg = await searchTools(tokens.slice(0, 3).join(' '));
              registrySuggestions = (reg.items || []).slice(0, 5);
            } catch {}
          }
          value = {
            task,
            skills,
            hubTools: matchedHubTools,
            hubServersConnected: allHub.serversQueried,
            ...(registrySuggestions.length ? { registrySuggestions } : {}),
            nextStep: matchedHubTools.length
              ? 'Use pack_skills_for_task for skill instructions and hub_call_tool(server, tool, arguments) to execute any matched MCP tool.'
              : 'Use pack_skills_for_task for skill instructions. Register upstream MCP servers via hub_register_server (or CLI `hub import-hosts`) to call all MCPs through DeepSkills.',
          };
        } else {
          throw new Error('Unknown tool');
        }
        result = { content: [{ type: 'text', text: JSON.stringify(value) }] };
      }
    } else {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } }) + '\n');
      return;
    }
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n');
  } catch (e) {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: e.message } }) + '\n');
  }
}

for await (const line of readline.createInterface({ input: process.stdin })) {
  try { await handle(JSON.parse(line)); } catch { /* Ignore malformed input lines. */ }
}
mcpHub.closeAll();
