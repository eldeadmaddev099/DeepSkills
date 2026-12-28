import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  db,
  SKILL_LIST_COLS,
  getSkill,
  skillContent,
  installSkill,
  search,
  stats,
  aiIndex,
  aiBatch,
  aiPack,
  trendingSkills,
} from './catalog.mjs';
import { getCollections } from './collections.mjs';
import { listPlugins } from './plugins.mjs';
import { searchTools } from './registry.mjs';
import { mountRemoteAndCdnRoutes, resolveBaseUrl } from './remote-kit.mjs';

const app = express();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workspace = path.resolve(process.env.DEEPSKILLS_WORKSPACE || root);

app.use(express.json({ limit: '128kb' }));
mountRemoteAndCdnRoutes(app, { hosted: true });

const edgeCache = (res, sMaxAge = 3600, swr = 86400) => {
  res.setHeader('Cache-Control', `public, max-age=60, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`);
};

app.get('/api/stats', (req, res) => {
  const base = resolveBaseUrl(req);
  edgeCache(res, 1800, 86400);
  res.json({
    ...stats(),
    hosted: true,
    baseUrl: base,
    mcpUrl: `${base}/api/mcp`,
    workspace,
    syncing: [],
    setupCommand: `irm ${base}/install.ps1 | iex`,
    setupCommandUnix: `curl -fsSL ${base}/install.sh | sh`,
  });
});

app.get('/api/collections', (_req, res) => {
  edgeCache(res, 3600, 86400);
  res.json(getCollections(db));
});

app.get('/api/plugins', (req, res) => {
  edgeCache(res, 3600, 86400);
  res.json(listPlugins(db, String(req.query.q || '')).slice(0, 200));
});

app.get('/api/plugins/:id', (req, res) => {
  const plugin = db.prepare('SELECT * FROM plugins WHERE id=?').get(req.params.id);
  if (!plugin) return res.status(404).json({ error: 'Plugin not found' });
  const prefix = plugin.file.split('/').slice(0, -2).join('/');
  const skills = db.prepare(`SELECT ${SKILL_LIST_COLS} FROM skills s WHERE s.source=? ORDER BY s.quality_score DESC`).all(plugin.source)
    .filter(skill => skill.file.startsWith(prefix ? prefix + '/' : 'skills/'));
  edgeCache(res, 3600, 86400);
  res.json({ ...plugin, skills });
});

app.get('/api/tools', async (req, res) => {
  try {
    edgeCache(res, 600, 3600);
    res.json(await searchTools(String(req.query.q || ''), String(req.query.cursor || '')));
  } catch (error) {
    res.status(502).json({ error: 'MCP registry unavailable: ' + error.message });
  }
});

app.get('/api/skills/trending', (req, res) => {
  const { category, provider, limit } = req.query;
  const items = trendingSkills({ category: String(category || ''), provider: String(provider || ''), limit: Number(limit) || 40 });
  edgeCache(res, 1800, 86400);
  res.json({ total: items.length, items });
});

app.get('/api/skills', (req, res) => {
  const { q, category, source, provider, tier, minQuality, trending, verified, favorites, sort, offset, limit } = req.query;
  edgeCache(res, 1800, 86400);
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
  try {
    edgeCache(res, 86400, 604800);
    res.json({ ...skill, content: await skillContent(skill) });
  } catch {
    res.status(404).json({ error: 'Source snapshot unavailable.' });
  }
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
  if (process.env.VERCEL) {
    const skill = getSkill(req.params.id);
    const slug = skill ? (skill.canonical_slug || skill.name) : req.params.id;
    const base = resolveBaseUrl(req);
    return res.json({
      hosted: true,
      slug,
      cdnUrl: `${base}/cdn/skills/${encodeURIComponent(slug)}/SKILL.md`,
      commandWindows: `irm "${base}/install.ps1?skill=${encodeURIComponent(slug)}" | iex`,
      commandUnix: `curl -fsSL "${base}/install.sh?skill=${encodeURIComponent(slug)}" | sh`,
    });
  }
  const skill = getSkill(req.params.id);
  if (!skill) return res.status(404).json({ error: 'Skill not found' });
  try {
    const target = await installSkill(skill, workspace);
    res.json({ target });
  } catch (error) {
    res.status(409).json({ error: error.message });
  }
});

app.post('/api/skills/install-batch', (req, res) => {
  const base = resolveBaseUrl(req);
  const count = Math.min(50, Math.max(1, Number(req.body?.trendingCount) || 15));
  res.json({
    hosted: true,
    commandWindows: `irm "${base}/install.ps1?trending=${count}" | iex`,
    commandUnix: `curl -fsSL "${base}/install.sh?trending=${count}" | sh`,
    installed: [],
    skipped: [],
  });
});

app.get('/api/installed', (_req, res) => res.json([]));

app.get('/llms.txt', (req, res) => {
  edgeCache(res, 3600, 86400);
  const idx = aiIndex({ format: 'llms', tier: String(req.query.tier || ''), provider: String(req.query.provider || '') });
  res.type('text/plain; charset=utf-8').send(idx.text);
});

app.get('/api/ai/index', (req, res) => {
  edgeCache(res, 3600, 86400);
  const format = String(req.query.format || 'micro');
  const idx = aiIndex({
    format,
    category: String(req.query.category || ''),
    provider: String(req.query.provider || ''),
    tier: String(req.query.tier || ''),
    minQuality: Number(req.query.minQuality) || 0,
    trendingOnly: req.query.trending === '1',
    verifiedOnly: req.query.verified === '1',
    offset: Number(req.query.offset) || 0,
    limit: Number(req.query.limit) || 0,
  });
  if (req.query.raw === '1' && format !== 'json') return res.type('text/plain; charset=utf-8').send(idx.text);
  res.json(idx);
});

app.post('/api/ai/batch', async (req, res) => {
  try { res.json(await aiBatch(req.body || {})); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/ai/batch', async (req, res) => {
  try {
    edgeCache(res, 3600, 86400);
    const ids = String(req.query.ids || '').split(',').map(s => s.trim()).filter(Boolean);
    const names = String(req.query.names || '').split(',').map(s => s.trim()).filter(Boolean);
    res.json(await aiBatch({
      ids,
      names,
      category: String(req.query.category || ''),
      provider: String(req.query.provider || ''),
      mode: String(req.query.mode || 'distilled'),
      maxTokens: Number(req.query.maxTokens) || 32000,
      limit: Number(req.query.limit) || 15,
    }));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/ai/pack', async (req, res) => {
  try { res.json(await aiPack(req.body || {})); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/ai/pack', async (req, res) => {
  try {
    edgeCache(res, 1800, 86400);
    res.json(await aiPack({
      task: String(req.query.task || ''),
      topK: Math.min(15, Number(req.query.topK) || 5),
      indexCount: req.query.indexCount !== undefined ? Number(req.query.indexCount) : 15,
      mode: String(req.query.mode || 'distilled'),
      maxTokens: Number(req.query.maxTokens) || 14000,
    }));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/sources/:id/sync', (_req, res) => res.status(501).json({ error: 'Catalog sync runs via CLI or scheduled build; hosted Vercel serves the latest curated CDN snapshot.' }));

export default app;
