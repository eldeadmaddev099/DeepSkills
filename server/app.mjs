import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, getSkill, skillContent, installSkill, search, stats, syncSource } from './catalog.mjs';
import { sources } from './sources.mjs';
import { getCollections } from './collections.mjs';
import { listPlugins } from './plugins.mjs';
import { searchTools } from './registry.mjs';
const app = express();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workspace = path.resolve(process.env.DEEPSKILLS_WORKSPACE || root);
const jobs = new Map();
app.use(express.json({ limit: '16kb' }));
app.get('/api/stats', (_req, res) => res.json({ ...stats(), workspace, syncing: [...jobs.keys()],
  setupCommand: "& '" + path.join(root, 'scripts', 'Connect-DeepSkills.ps1').replaceAll("'", "''") + "'" }));
app.get('/api/collections', (_req, res) => res.json(getCollections(db)));
app.get('/api/plugins', (req, res) => res.json(listPlugins(db, String(req.query.q || '')).slice(0, 200)));
app.get('/api/plugins/:id', (req, res) => {
  const plugin = db.prepare('SELECT * FROM plugins WHERE id=?').get(req.params.id);
  if (!plugin) return res.status(404).json({ error: 'Plugin not found' });
  const prefix = plugin.file.split('/').slice(0, -2).join('/');
  const skills = db.prepare('SELECT * FROM skills WHERE source=?').all(plugin.source)
    .filter(s => s.file.startsWith(prefix ? prefix + '/' : 'skills/'));
  res.json({ ...plugin, skills });
});
app.get('/api/tools', async (req, res) => {
  try { res.json(await searchTools(String(req.query.q || ''), String(req.query.cursor || ''))); }
  catch (e) { res.status(502).json({ error: 'MCP registry unavailable: ' + e.message }); }
});
app.get('/api/skills', (req, res) => {
  const { q, category, source, favorites, offset, limit } = req.query;
  res.json(search({ q, category, source, favorites: favorites === '1', offset: Number(offset) || 0, limit: Number(limit) || 30 }));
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
db.exec('CREATE TABLE IF NOT EXISTS installs (id TEXT PRIMARY KEY, target TEXT, installed TEXT)');
app.get('/api/installed', (_req, res) => res.json(db.prepare('SELECT s.*, i.target, i.installed FROM installs i JOIN skills s ON s.id=i.id ORDER BY i.installed DESC').all().filter(i => path.dirname(path.dirname(path.dirname(i.target))) === workspace)));
app.post('/api/sources/:id/sync', (req, res) => {
  const source = sources.find(s => s.id === req.params.id);
  if (!source) return res.status(404).json({ error: 'Source not found' });
  if (!jobs.has(source.id)) {
    const job = syncSource(source).catch(e => console.error(source.id, e.message)).finally(() => jobs.delete(source.id));
    jobs.set(source.id, job);
  }
  res.status(202).json({ syncing: source.id });
});
app.use(express.static(path.join(root, 'dist')));
app.get('/{*rest}', (_req, res) => res.sendFile(path.join(root, 'dist', 'index.html')));
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Request failed' }); });
const port = Number(process.env.PORT || 4173);
app.listen(port, '127.0.0.1', () => console.log('DeepSkills listening at http://127.0.0.1:' + port));
