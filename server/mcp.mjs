// Local stdio MCP endpoint. Protocol messages are newline-delimited JSON-RPC.
import readline from 'node:readline';
import { search, recommend, getSkill, skillContent, stats } from './catalog.mjs';
import { db } from './catalog.mjs';
import { listPlugins } from './plugins.mjs';
import { searchTools } from './registry.mjs';
const tools = [
  { name: 'search_plugins', description: 'Search indexed plugin manifests.', inputSchema: { type: 'object', properties: { query: { type: 'string' } } } },
  { name: 'search_mcp_registry', description: 'Search the public MCP server registry.', inputSchema: { type: 'object', properties: { query: { type: 'string' } } } },
  { name: 'recommend_skills', description: 'Rank relevant skills from the complete DeepSkills catalog for a natural-language task. Use get_skill to open the selected result.', inputSchema: { type: 'object', properties: { task: { type: 'string' } }, required: ['task'] } },
  { name: 'search_skills', description: 'Search the complete local DeepSkills catalog by name or topic. Results include catalog totals, match totals, returned totals, skill IDs, and pagination inputs.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, category: { type: 'string' }, limit: { type: 'number', minimum: 1, maximum: 100 }, offset: { type: 'number', minimum: 0 } }, required: ['query'] } },
  { name: 'get_skill', description: 'Open the complete SKILL.md instructions and source metadata for any indexed skill ID returned by search_skills or recommend_skills.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'list_sources', description: 'List indexed skill sources and their snapshot status, including exact indexed counts.', inputSchema: { type: 'object', properties: {} } },
  { name: 'catalog_status', description: 'Return exact total catalog skill count and source/category coverage. Use this before saying whether DeepSkills can access all skills.', inputSchema: { type: 'object', properties: {} } },
];
async function handle(msg) {
  if (msg.id === undefined) return;
  let result;
  try {
    if (msg.method === 'initialize') result = { protocolVersion: ['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'deepskills', version: '1.0.0' } };
    else if (msg.method === 'ping') result = {};
    else if (msg.method === 'tools/list') result = { tools };
    else if (msg.method === 'tools/call') {
      const a = msg.params?.arguments || {};
      let value;
      if (msg.params.name === 'search_plugins') value = listPlugins(db, String(a.query || '')).slice(0, 30);
      else if (msg.params.name === 'search_mcp_registry') value = await searchTools(String(a.query || ''));
      else if (msg.params.name === 'recommend_skills') {
        const items = recommend(a.task, 20);
        value = { task: String(a.task || ''), catalogTotal: stats().total, returned: items.length, items };
      } else if (msg.params.name === 'search_skills') {
        const limit = Math.min(100, Math.max(1, Number(a.limit) || 20));
        const offset = Math.max(0, Number(a.offset) || 0);
        const found = search({ q: String(a.query || ''), category: String(a.category || ''), limit, offset });
        value = { query: String(a.query || ''), catalogTotal: stats().total, matched: found.total, returned: found.items.length, offset, limit, items: found.items };
      }
      else if (msg.params.name === 'get_skill') {
        const s = getSkill(String(a.id || ''));
        if (!s) throw new Error('Skill not found');
        value = { ...s, content: await skillContent(s) };
      } else if (msg.params.name === 'list_sources') value = stats();
      else if (msg.params.name === 'catalog_status') {
        const s = stats();
        value = { total: s.total, sources: s.sources, categories: s.categories, snapshotScope: 'The indexed local catalog contains these skills. Use search_skills or recommend_skills to find relevant matches; this does not guarantee every upstream skill is installed or accessible offline.' };
      } else throw new Error('Unknown tool');
      result = { content: [{ type: 'text', text: JSON.stringify(value) }] };
    } else {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } }) + '\n'); return;
    }
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n');
  } catch (e) {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: e.message } }) + '\n');
  }
}
for await (const line of readline.createInterface({ input: process.stdin })) {
  try { await handle(JSON.parse(line)); } catch { /* Ignore malformed input lines. */ }
}
