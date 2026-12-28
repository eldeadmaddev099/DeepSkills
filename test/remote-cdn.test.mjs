import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { mkdtemp, rm } from 'node:fs/promises';

const temp = await mkdtemp(path.join(os.tmpdir(), 'deepskills-vercel-test-'));
process.env.DEEPSKILLS_DATA = temp;
process.env.VERCEL = '1';

const t0 = performance.now();
const { default: app } = await import('../server/vercel-app.mjs');
const coldStartMs = performance.now() - t0;

const server = await new Promise(resolve => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const base = `http://127.0.0.1:${server.address().port}`;

test('Vercel serverless cold-start seeding from catalog/seed.json completes cleanly', () => {
  assert.ok(coldStartMs < 15000, `expected cold start < 15000ms, got ${coldStartMs.toFixed(1)}ms`);
});

test('Remote Streamable HTTP MCP (/api/mcp) handles handshake, tools, resources, and CORS', async () => {
  const cardRes = await fetch(`${base}/api/mcp`);
  assert.equal(cardRes.status, 200);
  assert.equal(cardRes.headers.get('access-control-allow-origin'), '*');
  const card = await cardRes.json();
  assert.equal(card.name, 'deepskills-cloud');
  assert.ok(card.catalogTotal > 5000);
  assert.ok(card.tools.includes('read_all_skills_index'));

  const rpc = async (method, params = {}, id = 1) => {
    const r = await fetch(`${base}/api/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });
    assert.equal(r.status, 200);
    return r.json();
  };

  const init = await rpc('initialize', { protocolVersion: '2025-06-18' });
  assert.equal(init.result.serverInfo.name, 'deepskills-cloud');

  const tools = await rpc('tools/list');
  assert.equal(tools.result.tools.length, 12);

  const mapCall = await rpc('tools/call', { name: 'read_all_skills_index', arguments: { format: 'catalog-map' } });
  assert.match(mapCall.result.content[0].text, /DeepSkills Catalog Map/);

  const statusCall = await rpc('tools/call', { name: 'catalog_status', arguments: {} });
  const statusText = statusCall.result.content[0].text;
  assert.ok(!/china|chinese/i.test(statusText), 'catalog_status must not expose internal regional filtering labels');
  const statusData = JSON.parse(statusText);
  assert.equal(statusData.transport, 'cloud-http');
  assert.equal(statusData.exposedTools.length, 12);
  assert.equal(statusData.curation?.chinaRemoved, undefined);
  assert.equal(statusData.curation?.rejectionReasons, undefined);
  assert.ok(statusData.cdn.llmsTxt.endsWith('/llms.txt'));
  assert.ok(statusData.mcpEndpoint.endsWith('/api/mcp'));

  const recCall = await rpc('tools/call', {
    name: 'recommend_skills',
    arguments: { task: 'Build a Next.js + Supabase SaaS app with Stripe billing and Playwright E2E tests', limit: 4 },
  });
  const recItems = JSON.parse(recCall.result.content[0].text).items;
  const joined = recItems.map(i => `${i.name} ${i.provider}`).join(' ').toLowerCase();
  assert.match(joined, /next/);
  assert.match(joined, /supabase/);
  assert.match(joined, /stripe/);
  assert.match(joined, /playwright/);

  const resRead = await rpc('resources/read', { uri: 'deepskills://index/map' });
  assert.match(resRead.result.contents[0].text, /DeepSkills Catalog Map/);
});

test('Global Skill CDN endpoints return cached text/markdown/json with CORS', async () => {
  for (const [ep, match] of [
    ['/llms.txt', /# DeepSkills/],
    ['/cdn/index.txt', /DeepSkills Micro Index/],
    ['/cdn/map.txt', /DeepSkills Catalog Map/],
    ['/cdn/tier-s.txt', /DeepSkills Micro Index/],
    ['/cdn/trending.txt', /DeepSkills Fast Index/],
  ]) {
    const r = await fetch(base + ep);
    assert.equal(r.status, 200, `${ep} failed`);
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    assert.match(r.headers.get('cache-control') || '', /s-maxage=/);
    assert.match(await r.text(), match);
  }

  const statsRes = await fetch(`${base}/api/stats`);
  const statsRaw = await statsRes.text();
  assert.ok(!/china|chinese/i.test(statsRaw), '/api/stats must not expose internal regional filtering labels');
  const st = JSON.parse(statsRaw);
  assert.equal(st.hosted, true);
  assert.equal(st.curation?.chinaRemoved, undefined);
  assert.equal(st.curation?.rejectionReasons, undefined);
  assert.match(st.setupCommand, /install\.ps1/);
  assert.match(st.setupCommandUnix, /install\.sh/);
});

test('One-line universal installers (/install.ps1 and /install.sh) support MCP setup, single skill, and trending pack', async () => {
  const psAll = await (await fetch(`${base}/install.ps1`)).text();
  assert.match(psAll, /CLOUD MCP \+ SKILL CDN SETUP/);
  assert.match(psAll, /0x2588/);
  assert.match(psAll, /##########/);
  assert.match(psAll, /\/api\/mcp/);
  assert.ok(!psAll.includes('-AsHashtable'), 'must remain compatible with Windows PowerShell 5.1');

  const psSkill = await (await fetch(`${base}/install.ps1?skill=frontend-design`)).text();
  assert.match(psSkill, /\$skill = 'frontend-design'/);
  assert.match(psSkill, /\/cdn\/skills\/\$skill\/SKILL\.md/);

  const psTrend = await (await fetch(`${base}/install.ps1?trending=10`)).text();
  assert.match(psTrend, /\$count = 10/);
  assert.match(psTrend, /\/api\/skills\/trending\?limit=\$count/);

  const shAll = await (await fetch(`${base}/install.sh`)).text();
  assert.match(shAll, /CLOUD MCP \+ SKILL CDN SETUP/);
  assert.match(shAll, /██████████/);
  assert.match(shAll, /\/api\/mcp/);

  const shSkill = await (await fetch(`${base}/install.sh?skill=frontend-design`)).text();
  assert.match(shSkill, /SKILL='frontend-design'/);
  assert.match(shSkill, /\/cdn\/skills\/\$SKILL\/SKILL\.md/);
});

test.after(async () => {
  await new Promise(resolve => server.close(resolve));
  const { db } = await import('../server/catalog.mjs');
  db.close();
  await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
