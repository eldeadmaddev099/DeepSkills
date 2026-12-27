import { DatabaseSync } from 'node:sqlite';
import { mkdir, readdir, readFile, writeFile, cp, access, mkdtemp, rm, rename } from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { sources } from './sources.mjs';
import { extractArchive } from './archive.mjs';
import { initPlugins, indexPlugins } from './plugins.mjs';

const run = promisify(execFile);
export const dataDir = path.resolve(process.env.DEEPSKILLS_DATA || (process.env.VERCEL ? path.join(os.tmpdir(), 'deepskills') : '.deepskills'));
mkdirSync(dataDir, { recursive: true });
export const db = new DatabaseSync(path.join(dataDir, 'catalog.sqlite'));
db.exec(`
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS skills (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
    category TEXT NOT NULL, source TEXT NOT NULL, repo TEXT NOT NULL,
    file TEXT NOT NULL, revision TEXT NOT NULL, updated TEXT NOT NULL
  );
  CREATE VIRTUAL TABLE IF NOT EXISTS skill_search USING fts5(id UNINDEXED, name, description, category, source, tokenize='unicode61');
  CREATE TABLE IF NOT EXISTS favorites (id TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS source_state (id TEXT PRIMARY KEY, revision TEXT, synced TEXT, count INTEGER, error TEXT);
  CREATE TABLE IF NOT EXISTS installs (id TEXT PRIMARY KEY, target TEXT, installed TEXT);
`);
const seedFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../catalog/seed.json');
initPlugins(db);
if (!process.env.DEEPSKILLS_NO_SEED && !db.prepare('SELECT count(*) AS n FROM skills').get().n && existsSync(seedFile)) {
  const seed = JSON.parse(readFileSync(seedFile, 'utf8'));
  db.exec('BEGIN');
  try {
    const insert = db.prepare('INSERT INTO skills VALUES (?,?,?,?,?,?,?,?,?)');
    const index = db.prepare('INSERT INTO skill_search VALUES (?,?,?,?,?)');
    for (const r of seed.skills) {
      insert.run(r.id, r.name, r.description, r.category, r.source, r.repo, r.file, r.revision, r.updated);
      index.run(r.id, r.name, r.description, r.category, r.repo);
    }
    const state = db.prepare('INSERT OR REPLACE INTO source_state VALUES (?,?,?,?,NULL)');
    for (const s of seed.sources) state.run(s.id, s.revision, s.synced, s.count);
    const pluginInsert = db.prepare('INSERT OR REPLACE INTO plugins VALUES (?,?,?,?,?,?,?,?)');
    for (const p of seed.plugins || []) pluginInsert.run(p.id,p.name,p.description,p.source,p.repo,p.file,p.revision,p.version);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const groups = [
  ['Design', /design|figma|typography|creative|branding|visual|ui\/ux|ux\b|artwork/i],
  ['Documents', /pdf|docx|pptx|xlsx|spreadsheet|presentation|document|slides|word\b/i],
  ['Data', /data|analytics|statistics|visualization|sql\b|dashboard/i],
  ['AI & ML', /machine learning|llm|model training|hugging face|inference|agent development|prompt/i],
  ['Games & 3D', /unity|unreal|blender|3d\b|game development|animation/i],
  ['Business', /marketing|sales|finance|business|productivity|campaign|customer/i],
  ['Research', /research|literature|citation|academic|paper\b/i],
  ['Development', /code|react|typescript|javascript|python|software|web|developer|api\b|testing|development/i],
  ['Writing', /writing|copywriting|editorial|content|documentation|writer/i],
];
export function categorize(name, description, file) {
  const title = name.replace(/[-_]/g, ' ');
  return groups.find(([, re]) => re.test(title))?.[0]
    || groups.find(([, re]) => re.test(description))?.[0]
    || 'General';
}
export function metadata(content) {
  const block = content.match(/^\uFEFF?---\s*\r?\n([\s\S]*?)\r?\n---(?:\s|$)/);
  if (!block) return null;
  const lines = block[1].split(/\r?\n/);
  function field(key) {
    const i = lines.findIndex(l => l.startsWith(key + ':'));
    if (i < 0) return '';
    let v = lines[i].slice(key.length + 1).trim();
    if (/^[>|][-+]?\s*$/.test(v)) {
      const tail = [];
      for (let j = i + 1; j < lines.length && (/^\s/.test(lines[j]) || !lines[j]); j++) tail.push(lines[j].trim());
      v = tail.join(' ').trim();
    }
    return v.replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
  }
  const name = field('name'), description = field('description');
  return name && description ? { name, description } : null;
}
async function walk(root, dir = root) {
  const result = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory() && !['.git', 'node_modules', '.venv', 'dist', 'vendor'].includes(e.name))
      result.push(...await walk(root, path.join(dir, e.name)));
    else if (e.isFile() && e.name === 'SKILL.md') result.push(path.relative(root, path.join(dir, e.name)).split(path.sep).join('/'));
  }
  return result;
}
const cacheRoot = path.join(dataDir, 'sources');
export async function syncSource(source) {
  await mkdir(cacheRoot, { recursive: true });
  const tmp = await mkdtemp(path.join(cacheRoot, source.id + '-'));
  const dest = path.join(cacheRoot, source.id);
  try {
    const response = await fetch('https://api.github.com/repos/' + source.repo + '/commits/HEAD', {
      headers: { 'User-Agent': 'DeepSkills', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new Error('GitHub revision request failed: ' + response.status);
    const revision = (await response.json()).sha;
    if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Invalid source revision');
    const archive = await fetch('https://codeload.github.com/' + source.repo + '/tar.gz/' + revision, { signal: AbortSignal.timeout(180000) });
    if (!archive.ok) throw new Error('Source download failed: ' + archive.status);
    const extracted = path.join(tmp, 'extracted');
    await mkdir(extracted);
    await extractArchive(Buffer.from(await archive.arrayBuffer()), extracted);
    const folders = await readdir(extracted, { withFileTypes: true });
    const root = path.join(extracted, folders.find(e => e.isDirectory()).name);
    const rows = [];
    for (const file of await walk(root)) {
      const content = await readFile(path.join(root, file), 'utf8');
      const m = metadata(content);
      if (!m) continue;
      const id = createHash('sha256').update(source.repo + ':' + file).digest('hex').slice(0, 20);
      rows.push({ id, ...m, description: m.description.slice(0, 4000), category: categorize(m.name, m.description, file), source: source.id, repo: source.repo, file, revision, updated: new Date().toISOString() });
    }
    if (!rows.length) throw new Error('No valid skills found');
    // Keep the previous snapshot until the new clone is ready.
    const backup = dest + '.previous';
    await rm(backup, { recursive: true, force: true });
    await indexPlugins(db, dest, source, revision);
    try { await rename(dest, backup); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    try { await rename(root, dest); } catch (e) { try { await rename(backup, dest); } catch {} throw e; }
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM skill_search WHERE id IN (SELECT id FROM skills WHERE source=?)').run(source.id);
      db.prepare('DELETE FROM skills WHERE source=?').run(source.id);
      const insert = db.prepare('INSERT INTO skills VALUES (?,?,?,?,?,?,?,?,?)');
      const index = db.prepare('INSERT INTO skill_search VALUES (?,?,?,?,?)');
      for (const r of rows) {
        insert.run(r.id, r.name, r.description, r.category, r.source, r.repo, r.file, r.revision, r.updated);
        index.run(r.id, r.name, r.description, r.category, r.repo);
      }
      db.prepare('INSERT OR REPLACE INTO source_state VALUES (?,?,?,?,NULL)').run(source.id, revision, new Date().toISOString(), rows.length);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    await rm(backup, { recursive: true, force: true });
    return rows.length;
  } catch (e) {
    db.prepare('INSERT INTO source_state(id,error) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET error=excluded.error').run(source.id, String(e.message).slice(0, 500));
    throw e;
  } finally { await rm(tmp, { recursive: true, force: true }); }
}
export function getSkill(id) { return db.prepare('SELECT * FROM skills WHERE id=?').get(id); }
export async function skillContent(skill) {
  const state = db.prepare('SELECT revision FROM source_state WHERE id=?').get(skill.source);
  if (state?.revision === skill.revision) {
    try { return await readFile(path.join(cacheRoot, skill.source, skill.file), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  const response = await fetch('https://raw.githubusercontent.com/' + skill.repo + '/' + skill.revision + '/' + skill.file.split('/').map(encodeURIComponent).join('/'), { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Could not retrieve the source file');
  return response.text();
}
export async function installSkill(skill, workspace) {
  const name = skill.name;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error('Skill name is not a valid directory name');
  const target = path.join(workspace, '.agents', 'skills', name);
  try { await access(target); throw new Error('A skill with this name is already installed'); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = await mkdtemp(path.join(dataDir, 'install-'));
  try {
    let root = path.join(cacheRoot, skill.source);
    const state = db.prepare('SELECT revision FROM source_state WHERE id=?').get(skill.source);
    if (state?.revision !== skill.revision || !existsSync(path.join(root, skill.file))) {
      const response = await fetch('https://codeload.github.com/' + skill.repo + '/tar.gz/' + skill.revision, { signal: AbortSignal.timeout(180000) });
      if (!response.ok) throw new Error('Could not retrieve the source snapshot');
      await extractArchive(Buffer.from(await response.arrayBuffer()), temporary);
      root = path.join(temporary, (await readdir(temporary, { withFileTypes: true })).find(e => e.isDirectory()).name);
    }
    await cp(path.dirname(path.join(root, skill.file)), target, { recursive: true, errorOnExist: true, force: false });
    db.prepare('INSERT OR REPLACE INTO installs VALUES (?,?,?)').run(skill.id, target, new Date().toISOString());
  } finally { await rm(temporary, { recursive: true, force: true }); }
  return target;
}
export function search({ q = '', category = '', source = '', favorites = false, offset = 0, limit = 30 } = {}) {
  const where = [], args = [];
  const tokens = String(q).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  let join = '', order = "CASE s.name WHEN 'frontend-design' THEN 0 WHEN 'vercel-react-best-practices' THEN 1 WHEN 'pdf' THEN 2 ELSE 3 END, s.name COLLATE NOCASE, s.id";
  if (tokens.length) {
    join = ' JOIN skill_search ON skill_search.id=s.id';
    where.push('skill_search MATCH ?');
    args.push(tokens.slice(0, 12).map(t => '"' + t + '"*').join(' AND '));
    order = 'bm25(skill_search, 0, 8, 2, 3, 1), s.name COLLATE NOCASE';
  }
  if (category) { where.push('s.category=?'); args.push(category); }
  if (source) { where.push('s.source=?'); args.push(source); }
  if (favorites) where.push('s.id IN (SELECT id FROM favorites)');
  const from = ' FROM skills s' + join + (where.length ? ' WHERE ' + where.join(' AND ') : '');
  const total = db.prepare('SELECT count(*) AS n' + from).get(...args).n;
  const items = db.prepare('SELECT s.*, s.id IN (SELECT id FROM favorites) AS favorite' + from + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?').all(...args, Math.min(100, Math.max(1, limit)), Math.max(0, offset));
  return { total, items };
}
export function recommend(task, limit = 8) {
  const stop = new Set(['the','and','for','with','from','that','this','into','create','make','help','build','using','have','want','skill','skills','task','a','an','to','of','in','my','i']);
  const words = [...new Set(String(task).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])].filter(w => w.length > 1 && !stop.has(w)).slice(0, 12);
  if (!words.length) return [];
  const match = words.map(w => '"' + w + '"*').join(' OR ');
  return db.prepare(`SELECT s.*, bm25(skill_search,0,10,2,4,1) AS score
    FROM skill_search JOIN skills s ON s.id=skill_search.id
    WHERE skill_search MATCH ? ORDER BY score LIMIT ?`).all(match, Math.max(1, Math.min(20, limit)));
}
export function stats() {
  return {
    total: db.prepare('SELECT count(*) AS n FROM skills').get().n,
    categories: db.prepare('SELECT category AS name, count(*) AS count FROM skills GROUP BY category ORDER BY category').all(),
    sources: sources.map(s => ({ ...s, ...db.prepare('SELECT * FROM source_state WHERE id=?').get(s.id) })),
    favorites: db.prepare('SELECT count(*) AS n FROM favorites').get().n,
  };
}
