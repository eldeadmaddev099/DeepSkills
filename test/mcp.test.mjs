import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm, writeFile, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import readline from 'node:readline';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1')), '..');
const temp = await mkdtemp(path.join(os.tmpdir(), 'deepskills-mcp-test-'));

// Seed isolated test data dir (reusing curated catalog.sqlite if present, otherwise seed.json loads automatically).
const liveDb = path.join(root, '.deepskills', 'catalog.sqlite');
if (existsSync(liveDb)) {
  await copyFile(liveDb, path.join(temp, 'catalog.sqlite'));
}

// Create a real mock upstream stdio MCP server script
const mockStdioPath = path.join(temp, 'mock-upstream-mcp.mjs');
await writeFile(mockStdioPath, `
import readline from 'node:readline';
for await (const line of readline.createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const msg = JSON.parse(line);
  if (msg.id === undefined) continue;
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mock-math', version: '1.0.0' } } }) + '\\n');
  } else if (msg.method === 'tools/list') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [
      { name: 'sum_numbers', description: 'Add two numbers together for calculations', inputSchema: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } }, required: ['a', 'b'] } },
      { name: 'echo_text', description: 'Echo input text back verbatim', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
    ] } }) + '\\n');
  } else if (msg.method === 'tools/call') {
    const { name, arguments: a = {} } = msg.params;
    if (name === 'sum_numbers') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: JSON.stringify({ sum: Number(a.a) + Number(a.b) }) }] } }) + '\\n');
    } else if (name === 'echo_text') {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: String(a.text || '') }] } }) + '\\n');
    }
  }
}
`, 'utf8');

// Start a real mock upstream Streamable HTTP MCP server
const httpServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', chunk => { body += chunk; });
  req.on('end', () => {
    const msg = JSON.parse(body || '{}');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Mcp-Session-Id', 'test-session-1');
    if (msg.id === undefined) { res.writeHead(202); res.end(); return; }
    let result = {};
    if (msg.method === 'initialize') {
      result = { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mock-http', version: '1.0.0' } };
    } else if (msg.method === 'tools/list') {
      result = { tools: [{ name: 'deploy_status', description: 'Check live deployment status for a service', inputSchema: { type: 'object', properties: { service: { type: 'string' } } } }] };
    } else if (msg.method === 'tools/call') {
      result = { content: [{ type: 'text', text: JSON.stringify({ service: msg.params?.arguments?.service || 'api', state: 'healthy' }) }] };
    }
    res.writeHead(200);
    res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }));
  });
});
await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve));
const httpPort = httpServer.address().port;

// Spawn DeepSkills MCP server under test
const child = spawn(process.execPath, [path.join(root, 'server', 'mcp-entry.mjs')], {
  stdio: ['pipe', 'pipe', 'pipe'],
  env: { ...process.env, DEEPSKILLS_DATA: temp },
});
const pending = new Map();
let nextId = 1;
readline.createInterface({ input: child.stdout }).on('line', line => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.id !== undefined && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    p.resolve(msg);
  }
});
function rpc(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout on ${method}`)); }, 20000);
    pending.set(id, { resolve: v => { clearTimeout(timer); resolve(v); } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}
async function callTool(name, args = {}) {
  const res = await rpc('tools/call', { name, arguments: args });
  assert.equal(res.error, undefined, `MCP tool ${name} failed: ${res.error?.message}`);
  return res.result.content[0].text;
}

test('MCP protocol handshake, tools/list, and resources/list work', async () => {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18' });
  assert.equal(init.result.serverInfo.name, 'deepskills');
  assert.ok(init.result.capabilities.tools);
  assert.ok(init.result.capabilities.resources);

  const ping = await rpc('ping');
  assert.deepEqual(ping.result, {});

  const listed = await rpc('tools/list');
  const toolNames = listed.result.tools.map(t => t.name);
  for (const expected of [
    'read_all_skills_index', 'pack_skills_for_task', 'read_skills_batch', 'get_trending_skills',
    'recommend_skills', 'search_skills', 'get_skill', 'catalog_status', 'list_sources',
    'search_plugins', 'search_mcp_registry',
    'hub_list_servers', 'hub_register_server', 'hub_remove_server', 'hub_list_tools', 'hub_call_tool', 'hub_route_task',
  ]) {
    assert.ok(toolNames.includes(expected), 'missing MCP tool: ' + expected);
  }

  const resList = await rpc('resources/list');
  assert.equal(resList.result.resources.length, 6);

  const badMethod = await rpc('nonexistent/method');
  assert.equal(badMethod.error.code, -32601);
});

test('All 6 MCP resources return valid content', async () => {
  for (const uri of [
    'deepskills://index/all',
    'deepskills://index/map',
    'deepskills://index/tier-s',
    'deepskills://index/trending',
    'deepskills://llms.txt',
    'deepskills://hub/servers',
  ]) {
    const r = await rpc('resources/read', { uri });
    assert.equal(r.error, undefined, `resource ${uri} failed`);
    assert.ok(r.result.contents[0].text.length > 10, `resource ${uri} empty`);
  }
});

test('All catalog & AI fast-read MCP tools pass and contain zero China/Chinese results', async () => {
  const statusRaw = await callTool('catalog_status');
  assert.ok(!/china|chinese/i.test(statusRaw), 'catalog_status must not expose internal regional filtering labels');
  const status = JSON.parse(statusRaw);
  assert.ok(status.total > 5000, 'expected large curated catalog');
  assert.ok(status.providers.length >= 40, 'expected 40+ providers');
  assert.equal(status.curation?.chinaRemoved, undefined);
  assert.equal(status.curation?.rejectionReasons, undefined);

  const sourcesRaw = await callTool('list_sources');
  assert.ok(!/china|chinese/i.test(sourcesRaw), 'list_sources must not expose internal regional filtering labels');
  const sources = JSON.parse(sourcesRaw);
  assert.equal(sources.total, status.total);

  const mapText = await callTool('read_all_skills_index', { format: 'catalog-map' });
  assert.match(mapText, /DeepSkills Catalog Map/);

  const tierS = await callTool('read_all_skills_index', { format: 'micro', tier: 'S' });
  assert.match(tierS, /DeepSkills Micro Index/);

  const claudeJson = JSON.parse(await callTool('read_all_skills_index', { format: 'json', provider: 'Claude', limit: 10 }));
  assert.ok(claudeJson.items.length > 0);
  assert.ok(claudeJson.items.every(i => i.provider === 'Claude'));

  const trending = JSON.parse(await callTool('get_trending_skills', { limit: 10 }));
  assert.equal(trending.items.length, 10);

  const searched = JSON.parse(await callTool('search_skills', { query: 'frontend', limit: 5 }));
  assert.ok(searched.matched > 0);

  // Verify zero Chinese/China skills remain via MCP search
  for (const excluded of ['china', 'chinese', 'deepseek', 'qwen', 'feishu', 'lark', 'taobao', 'xiaohongshu', 'douyin', 'wechat', 'tiktok', 'bilibili']) {
    const res = JSON.parse(await callTool('search_skills', { query: excluded, limit: 5 }));
    assert.equal(res.matched, 0, `expected 0 matches for excluded term "${excluded}", got ${res.matched}`);
  }

  const rec = JSON.parse(await callTool('recommend_skills', { task: 'Build a Next.js React app with Supabase', limit: 5 }));
  assert.ok(rec.items.length > 0);

  const single = JSON.parse(await callTool('get_skill', { id: 'frontend-design' }));
  assert.equal(single.name, 'frontend-design');
  assert.ok(single.content.length > 200);

  const batch = await callTool('read_skills_batch', { names: ['frontend-design', 'shadcn', 'skill-creator'], mode: 'distilled' });
  assert.match(batch, /SKILL: frontend-design/);
  assert.match(batch, /SKILL: shadcn/);

  const pack = await callTool('pack_skills_for_task', { task: 'Deploy a Cloudflare Worker with Playwright testing', topK: 3 });
  assert.match(pack, /# DeepSkills Task Pack/);

  const plugins = JSON.parse(await callTool('search_plugins', { query: '' }));
  assert.ok(Array.isArray(plugins));
});

test('Unified MCP Hub federates BOTH stdio and HTTP upstream MCP servers through ONE DeepSkills MCP', async () => {
  // Verify self-registration is blocked
  const selfAttempt = await rpc('tools/call', { name: 'hub_register_server', arguments: { name: 'deepskills', command: 'node', args: ['server/mcp-entry.mjs'] } });
  assert.ok(selfAttempt.error, 'should block self-registration');

  // Register upstream stdio MCP server
  const regStdio = JSON.parse(await callTool('hub_register_server', {
    name: 'mock-math',
    command: process.execPath,
    args: [mockStdioPath],
    description: 'Math and echo stdio MCP server',
  }));
  assert.equal(regStdio.transport, 'stdio');

  // Register upstream HTTP MCP server
  const regHttp = JSON.parse(await callTool('hub_register_server', {
    name: 'mock-deploy',
    url: `http://127.0.0.1:${httpPort}/mcp`,
    description: 'Deployment health HTTP MCP server',
  }));
  assert.equal(regHttp.transport, 'http');

  // List servers
  const servers = JSON.parse(await callTool('hub_list_servers'));
  assert.equal(servers.registeredCount, 2);

  // Dynamically discover tools across ALL federated MCP servers in ONE call
  const allTools = JSON.parse(await callTool('hub_list_tools'));
  assert.equal(allTools.serversQueried, 2);
  assert.equal(allTools.toolCount, 3);
  const qualified = allTools.tools.map(t => t.qualifiedName).sort();
  assert.deepEqual(qualified, ['mock-deploy/deploy_status', 'mock-math/echo_text', 'mock-math/sum_numbers']);

  // Execute upstream stdio MCP tool through DeepSkills
  const sumRes = JSON.parse(await callTool('hub_call_tool', {
    server: 'mock-math',
    tool: 'sum_numbers',
    arguments: { a: 19, b: 23 },
  }));
  assert.equal(JSON.parse(sumRes.result.content[0].text).sum, 42);

  // Execute upstream HTTP MCP tool through DeepSkills
  const httpRes = JSON.parse(await callTool('hub_call_tool', {
    server: 'mock-deploy',
    tool: 'deploy_status',
    arguments: { service: 'deepskills-web' },
  }));
  assert.deepEqual(JSON.parse(httpRes.result.content[0].text), { service: 'deepskills-web', state: 'healthy' });

  // Unified task routing combines skills + live federated MCP tools in ONE call
  const routed = JSON.parse(await callTool('hub_route_task', { task: 'check deployment status and add numbers for service' }));
  assert.ok(routed.skills.length > 0);
  assert.ok(routed.hubTools.some(t => t.qualifiedName === 'mock-deploy/deploy_status'));

  // Remove both test servers cleanly
  const rm1 = JSON.parse(await callTool('hub_remove_server', { name: 'mock-math' }));
  const rm2 = JSON.parse(await callTool('hub_remove_server', { name: 'mock-deploy' }));
  assert.equal(rm1.removed, true);
  assert.equal(rm2.removed, true);
});

test.after(async () => {
  const exited = new Promise(resolve => child.once('exit', resolve));
  child.kill();
  await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 2000))]);
  await new Promise(resolve => httpServer.close(resolve));
  await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
