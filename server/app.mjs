import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  db,
  SKILL_LIST_COLS,
  getSkill,
  skillContent,
  installSkill,
  installSkillsBatch,
  search,
  stats,
  syncSource,
  aiIndex,
  aiBatch,
  aiPack,
  trendingSkills,
} from './catalog.mjs';
import { sources } from './sources.mjs';
import { getCollections } from './collections.mjs';
import { listPlugins } from './plugins.mjs';
import { searchTools } from './registry.mjs';
import { mcpHub } from './mcp-hub.mjs';
import { mountRemoteAndCdnRoutes, resolveBaseUrl } from './remote-kit.mjs';

const app = express();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workspace = path.resolve(process.env.DEEPSKILLS_WORKSPACE || root);
const jobs = new Map();

app.use(express.json({ limit: '128kb' }));
mountRemoteAndCdnRoutes(app, { hosted: false });

app.get('/api/stats', (req, res) => {
  const base = resolveBaseUrl(req);
  res.json({
    ...stats(),
    hosted: false,
    baseUrl: base,
    mcpUrl: `${base}/api/mcp`,
    workspace,
    syncing: [...jobs.keys()],
    setupCommand: "& '" + path.join(root, 'scripts', 'Connect-DeepSkills.ps1').replaceAll("'", "''") + "'",
    setupCommandCloud: `irm ${base}/install.ps1 | iex`,
    setupCommandUnix: `curl -fsSL ${base}/install.sh | sh`,
  });
});

app.get('/api/collections', (_req, res) => res.json(getCollections(db)));
app.get('/api/plugins', (req, res) => res.json(listPlugins(db, String(req.query.q || '')).slice(0, 200)));
app.get('/api/plugins/:id', (req, res) => {
  const plugin = db.prepare('SELECT * FROM plugins WHERE id=?').get(req.params.id);
  if (!plugin) return res.status(404).json({ error: 'Plugin not found' });
  const prefix = plugin.file.split('/').slice(0, -2).join('/');
  const skills = db.prepare(`SELECT ${SKILL_LIST_COLS} FROM skills s WHERE s.source=? ORDER BY s.quality_score DESC`).all(plugin.source)
    .filter(s => s.file.startsWith(prefix ? prefix + '/' : 'skills/'));
  res.json({ ...plugin, skills });
});

app.get('/api/tools', async (req, res) => {
  try { res.json(await searchTools(String(req.query.q || ''), String(req.query.cursor || ''))); }
  catch (e) { res.status(502).json({ error: 'MCP registry unavailable: ' + e.message }); }
});

app.get('/api/skills/trending', (req, res) => {
  const { category, provider, limit } = req.query;
  const items = trendingSkills({ category: String(category || ''), provider: String(provider || ''), limit: Number(limit) || 40 });
  res.json({ total: items.length, items });
});

app.get('/api/skills', (req, res) => {
  const { q, category, source, provider, tier, minQuality, trending, verified, favorites, sort, offset, limit } = req.query;
  res.json(search({
    q,
    category,
    source,
    provider,
    tier,
    minQuality: Number(minQuality) || 0,
    trending: trending === '1' || trending === 'true',
    verified: verified === '1' || verified === 'true',
    favorites: favorites === '1',
    sort: String(sort || 'featured'),
    offset: Number(offset) || 0,
    limit: Number(limit) || 30,
  }));
});

app.get('/api/skills/:id', async (req, res) => {
  const skill = getSkill(req.params.id);
  if (!skill) return res.status(404).json({ error: 'Skill not found' });
  try { res.json({ ...skill, content: await skillContent(skill) }); }
  catch { res.status(404).json({ error: 'Source snapshot unavailable. Sync this source again.' }); }
});

app.post('/api/skills/:id/favorite', (req, res) => {
  const skill = getSkill(req.params.id);
  if (!skill) return res.status(404).json({ error: 'Skill not found' });
  const exists = db.prepare('SELECT 1 FROM favorites WHERE id=?').get(skill.id);
  if (exists) db.prepare('DELETE FROM favorites WHERE id=?').run(skill.id);
  else db.prepare('INSERT INTO favorites VALUES (?)').run(skill.id);
  res.json({ favorite: !exists });
});

app.post('/api/skills/:id/install', async (req, res) => {
  const skill = getSkill(req.params.id);
  if (!skill) return res.status(404).json({ error: 'Skill not found' });
  try {
    const target = await installSkill(skill, workspace);
    res.json({ target });
  } catch (e) { res.status(409).json({ error: e.message }); }
});

app.post('/api/skills/install-batch', async (req, res) => {
  try {
    const { ids, names, trendingCount, provider } = req.body || {};
    let refs = [...(Array.isArray(ids) ? ids : []), ...(Array.isArray(names) ? names : [])];
    if (!refs.length && trendingCount) {
      refs = trendingSkills({ provider: String(provider || ''), limit: Math.min(50, Math.max(1, Number(trendingCount) || 10)) });
    }
    if (!refs.length) return res.status(400).json({ error: 'Specify ids, names, or trendingCount.' });
    res.json(await installSkillsBatch(refs.slice(0, 50), workspace));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Fast AI-native reading endpoints (all skills in one request, batch instructions, task pack)
app.get('/llms.txt', (req, res) => {
  const idx = aiIndex({ format: 'llms', tier: String(req.query.tier || ''), provider: String(req.query.provider || '') });
  res.type('text/plain; charset=utf-8').send(idx.text);
});

app.get('/api/ai/index', (req, res) => {
  const format = String(req.query.format || 'compact');
  const idx = aiIndex({
    format,
    category: String(req.query.category || ''),
    provider: String(req.query.provider || ''),
    source: String(req.query.source || ''),
    tier: String(req.query.tier || ''),
    minQuality: Number(req.query.minQuality) || 0,
    trendingOnly: req.query.trending === '1' || req.query.trending === 'true',
    verifiedOnly: req.query.verified === '1' || req.query.verified === 'true',
    offset: Number(req.query.offset) || 0,
    limit: Number(req.query.limit) || 0,
  });
  if (req.query.raw === '1' && format !== 'json') return res.type('text/plain; charset=utf-8').send(idx.text);
  res.json(idx);
});

app.post('/api/ai/batch', async (req, res) => {
  try {
    res.json(await aiBatch(req.body || {}));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/ai/batch', async (req, res) => {
  try {
    const ids = String(req.query.ids || '').split(',').map(s => s.trim()).filter(Boolean);
    const names = String(req.query.names || '').split(',').map(s => s.trim()).filter(Boolean);
    res.json(await aiBatch({
      ids,
      names,
      category: String(req.query.category || ''),
      provider: String(req.query.provider || ''),
      mode: String(req.query.mode || 'distilled'),
      maxTokens: Number(req.query.maxTokens) || 32000,
      limit: Number(req.query.limit) || 25,
    }));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/ai/pack', async (req, res) => {
  try {
    res.json(await aiPack(req.body || {}));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/ai/pack', async (req, res) => {
  try {
    res.json(await aiPack({
      task: String(req.query.task || ''),
      topK: Number(req.query.topK) || 5,
      indexCount: req.query.indexCount !== undefined ? Number(req.query.indexCount) : 15,
      mode: String(req.query.mode || 'distilled'),
      maxTokens: Number(req.query.maxTokens) || 14000,
    }));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/installed', (_req, res) => res.json(
  db.prepare(`SELECT ${SKILL_LIST_COLS}, i.target, i.installed FROM installs i JOIN skills s ON s.id=i.id ORDER BY i.installed DESC`)
    .all()
    .filter(i => path.dirname(path.dirname(path.dirname(i.target))) === workspace)
));

app.post('/api/sources/:id/sync', (req, res) => {
  const source = sources.find(s => s.id === req.params.id);
  if (!source) return res.status(404).json({ error: 'Source not found' });
  if (!jobs.has(source.id)) {
    const job = syncSource(source).catch(e => console.error(source.id, e.message)).finally(() => jobs.delete(source.id));
    jobs.set(source.id, job);
  }
  res.status(202).json({ syncing: source.id });
});

// Unified MCP Hub Gateway REST endpoints
app.get('/api/hub/servers', async (req, res) => {
  try { res.json(await mcpHub.listServers({ scanHostConfigs: req.query.scan === '1' })); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/hub/servers', async (req, res) => {
  try { res.json(await mcpHub.registerServer(req.body || {})); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.delete('/api/hub/servers/:name', async (req, res) => {
  try { res.json(await mcpHub.removeServer(req.params.name)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.post('/api/hub/import-hosts', async (_req, res) => {
  try { res.json(await mcpHub.importFromHosts()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.get('/api/hub/tools', async (req, res) => {
  try {
    res.json(await mcpHub.listTools({
      server: String(req.query.server || ''),
      query: String(req.query.q || ''),
      refresh: req.query.refresh === '1',
    }));
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/hub/call', async (req, res) => {
  try { res.json(await mcpHub.callTool(req.body || {})); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

app.use(express.static(path.join(root, 'dist')));
app.get('/{*rest}', (_req, res) => res.sendFile(path.join(root, 'dist', 'index.html')));
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Request failed' }); });

const port = Number(process.env.PORT || 4173);
app.listen(port, '127.0.0.1', () => console.log('DeepSkills listening at http://127.0.0.1:' + port));
