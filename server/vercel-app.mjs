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

app.use(express.json({ limit: '16kb' }));
app.get('/api/stats', (_req, res) => res.json({
  ...stats(),
  workspace,
  syncing: [],
  setupCommand: "& '.\\scripts\\Connect-DeepSkills.ps1'",
}));
app.get('/api/collections', (_req, res) => res.json(getCollections(db)));
app.get('/api/plugins', (req, res) => res.json(listPlugins(db, String(req.query.q || '')).slice(0, 200)));
app.get('/api/plugins/:id', (req, res) => {
  const plugin = db.prepare('SELECT * FROM plugins WHERE id=?').get(req.params.id);
  if (!plugin) return res.status(404).json({ error: 'Plugin not found' });
  const prefix = plugin.file.split('/').slice(0, -2).join('/');
  const skills = db.prepare('SELECT * FROM skills WHERE source=?').all(plugin.source)
    .filter(skill => skill.file.startsWith(prefix ? prefix + '/' : 'skills/'));
  res.json({ ...plugin, skills });
});
app.get('/api/tools', async (req, res) => {
  try {
    res.json(await searchTools(String(req.query.q || ''), String(req.query.cursor || '')));
  } catch (error) {
    res.status(502).json({ error: 'MCP registry unavailable: ' + error.message });
  }
});
app.get('/api/skills', (req, res) => {
  const { q, category, source, favorites, offset, limit } = req.query;
  res.json(search({ q, category, source, favorites: favorites === '1', offset: Number(offset) || 0, limit: Number(limit) || 30 }));
});
app.get('/api/skills/:id', async (req, res) => {
  const skill = getSkill(req.params.id);
  if (!skill) return res.status(404).json({ error: 'Skill not found' });
  try {
    res.json({ ...skill, content: await skillContent(skill) });
  } catch {
    res.status(404).json({ error: 'Source snapshot unavailable. Sync this source again.' });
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
  if (process.env.VERCEL) return res.status(501).json({ error: 'Installation requires the local DeepSkills server. Use the workspace or CLI.' });
  const skill = getSkill(req.params.id);
  if (!skill) return res.status(409).json({ error: 'Skill not found' });
  try {
    const target = await installSkill(skill, workspace);
    res.json({ target });
  } catch (error) {
    res.status(409).json({ error: error.message });
  }
});
app.post('/api/sources/:id/sync', (_req, res) => res.status(501).json({ error: 'Source sync requires the local DeepSkills server.' }));

export default app;
