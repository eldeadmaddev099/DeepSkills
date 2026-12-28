import { DatabaseSync } from 'node:sqlite';
import { mkdir, readdir, readFile, writeFile, cp, access, mkdtemp, rm, rename } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { sources, resolveProvider, providerColor } from './sources.mjs';
import { extractArchive } from './archive.mjs';
import { initPlugins, indexPlugins } from './plugins.mjs';
import {
  canonicalSlug,
  evaluateSkill,
  deduplicateSkills,
  distillContent,
  buildDigest,
  estimateTokens,
  qualityTier,
  isOfficialRepo,
} from './quality.mjs';
import {
  invalidateAiCache,
  buildAllSkillsIndex,
  readSkillsBatch,
  packSkillsForTask,
  getTrendingSkills,
  lookupSkillFast,
} from './ai-engine.mjs';

export const dataDir = path.resolve(process.env.DEEPSKILLS_DATA || (process.env.VERCEL ? path.join(os.tmpdir(), 'deepskills') : '.deepskills'));
mkdirSync(dataDir, { recursive: true });
export const db = new DatabaseSync(process.env.VERCEL ? ':memory:' : path.join(dataDir, 'catalog.sqlite'));

db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA synchronous=NORMAL;
  PRAGMA cache_size=-32000;
  PRAGMA temp_store=MEMORY;
  CREATE TABLE IF NOT EXISTS skills (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    source TEXT NOT NULL,
    repo TEXT NOT NULL,
    file TEXT NOT NULL,
    revision TEXT NOT NULL,
    updated TEXT NOT NULL
  );
  CREATE VIRTUAL TABLE IF NOT EXISTS skill_search USING fts5(id UNINDEXED, name, description, category, source, tokenize='unicode61');
  CREATE TABLE IF NOT EXISTS favorites (id TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS source_state (id TEXT PRIMARY KEY, revision TEXT, synced TEXT, count INTEGER, error TEXT);
  CREATE TABLE IF NOT EXISTS installs (id TEXT PRIMARY KEY, target TEXT, installed TEXT);
  CREATE TABLE IF NOT EXISTS curation_meta (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS skill_contents (id TEXT PRIMARY KEY, content TEXT, distilled TEXT);
`);

// Idempotent schema migration for quality, dedup, provider, and local AI content columns.
const existingCols = new Set(db.prepare('PRAGMA table_info(skills)').all().map(c => c.name));
const migrations = [
  ['canonical_slug', "TEXT NOT NULL DEFAULT ''"],
  ['provider', "TEXT NOT NULL DEFAULT ''"],
  ['quality_score', 'INTEGER NOT NULL DEFAULT 65'],
  ['quality_tier', "TEXT NOT NULL DEFAULT 'B'"],
  ['installs', 'INTEGER NOT NULL DEFAULT 0'],
  ['verified', 'INTEGER NOT NULL DEFAULT 0'],
  ['trending', 'INTEGER NOT NULL DEFAULT 0'],
  ['word_count', 'INTEGER NOT NULL DEFAULT 0'],
  ['token_estimate', 'INTEGER NOT NULL DEFAULT 0'],
  ['content_hash', "TEXT NOT NULL DEFAULT ''"],
  ['digest', "TEXT NOT NULL DEFAULT ''"],
  ['triggers', "TEXT NOT NULL DEFAULT ''"],
  ['has_content', 'INTEGER NOT NULL DEFAULT 0'],
  ['content', 'TEXT'],
  ['distilled', 'TEXT'],
];
for (const [col, def] of migrations) {
  if (!existingCols.has(col)) {
    db.exec(`ALTER TABLE skills ADD COLUMN ${col} ${def}`);
  }
}

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_skills_quality ON skills(quality_score DESC, installs DESC);
  CREATE INDEX IF NOT EXISTS idx_skills_installs ON skills(installs DESC, quality_score DESC);
  CREATE INDEX IF NOT EXISTS idx_skills_category ON skills(category, quality_score DESC);
  CREATE INDEX IF NOT EXISTS idx_skills_source ON skills(source);
  CREATE INDEX IF NOT EXISTS idx_skills_provider ON skills(provider);
  CREATE INDEX IF NOT EXISTS idx_skills_slug ON skills(canonical_slug);
`);

const seedFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../catalog/seed.json');
initPlugins(db);

export const SKILL_LIST_COLS = `
  s.id, s.name, s.canonical_slug, s.description, s.digest, s.triggers,
  s.category, s.source, s.provider, s.repo, s.file, s.revision, s.updated,
  s.quality_score, s.quality_tier, s.installs, s.verified, s.trending,
  s.word_count, s.token_estimate, s.has_content
`;

export function upsertSkillRow(r) {
  const slug = r.canonical_slug || canonicalSlug(r.name);
  const prov = r.provider || resolveProvider(r.source, r.repo);
  const score = Number.isFinite(r.quality_score) ? r.quality_score : (isOfficialRepo(r.repo) ? 75 : 68);
  const tier = r.quality_tier || qualityTier(score);
  const verified = r.verified != null ? Number(Boolean(r.verified)) : (isOfficialRepo(r.repo) ? 1 : 0);
  const installs = Number(r.installs || 0);
  const trending = r.trending != null ? Number(Boolean(r.trending)) : (installs >= 5000 ? 1 : 0);
  const digest = r.digest || (r.description || '').slice(0, 180);
  const triggers = Array.isArray(r.triggers) ? r.triggers.join(',') : String(r.triggers || '');
  const hasContent = r.content ? 1 : Number(r.has_content || 0);

  db.prepare(`
    INSERT OR REPLACE INTO skills (
      id, name, description, category, source, repo, file, revision, updated,
      canonical_slug, provider, quality_score, quality_tier, installs, verified, trending,
      word_count, token_estimate, content_hash, digest, triggers, has_content, content, distilled
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL)
  `).run(
    r.id, r.name, r.description, r.category, r.source, r.repo, r.file, r.revision, r.updated,
    slug, prov, score, tier, installs, verified, trending,
    Number(r.word_count || 0), Number(r.token_estimate || 0),
    String(r.content_hash || ''), digest, triggers, hasContent
  );
  if (r.content) {
    db.prepare('INSERT OR REPLACE INTO skill_contents (id, content, distilled) VALUES (?,?,?)')
      .run(r.id, r.content, r.distilled || distillContent(r.content));
  }
  db.prepare('DELETE FROM skill_search WHERE id=?').run(r.id);
  db.prepare('INSERT INTO skill_search VALUES (?,?,?,?,?)').run(
    r.id,
    r.name,
    r.description,
    r.category,
    [prov, r.repo, triggers.replaceAll(',', ' ')].filter(Boolean).join(' ')
  );
}

if (!process.env.DEEPSKILLS_NO_SEED && !db.prepare('SELECT count(*) AS n FROM skills').get().n && existsSync(seedFile)) {
  const seed = JSON.parse(readFileSync(seedFile, 'utf8'));
  db.exec('BEGIN');
  try {
    const insertSkill = db.prepare(`
      INSERT OR REPLACE INTO skills (
        id, name, description, category, source, repo, file, revision, updated,
        canonical_slug, provider, quality_score, quality_tier, installs, verified, trending,
        word_count, token_estimate, content_hash, digest, triggers, has_content, content, distilled
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL)
    `);
    const insertFts = db.prepare('INSERT INTO skill_search VALUES (?,?,?,?,?)');
    for (const r of seed.skills || []) {
      const slug = r.canonical_slug || canonicalSlug(r.name);
      const prov = r.provider || resolveProvider(r.source, r.repo);
      const score = Number.isFinite(r.quality_score) ? r.quality_score : (isOfficialRepo(r.repo) ? 75 : 68);
      const tier = r.quality_tier || qualityTier(score);
      const verified = r.verified != null ? Number(Boolean(r.verified)) : (isOfficialRepo(r.repo) ? 1 : 0);
      const installs = Number(r.installs || 0);
      const trending = r.trending != null ? Number(Boolean(r.trending)) : (installs >= 5000 ? 1 : 0);
      const digest = r.digest || (r.description || '').slice(0, 180);
      const triggers = Array.isArray(r.triggers) ? r.triggers.join(',') : String(r.triggers || '');
      insertSkill.run(
        r.id, r.name, r.description, r.category, r.source, r.repo, r.file, r.revision, r.updated,
        slug, prov, score, tier, installs, verified, trending,
        Number(r.word_count || 0), Number(r.token_estimate || 0),
        String(r.content_hash || ''), digest, triggers, 0
      );
      insertFts.run(
        r.id, r.name, r.description, r.category,
        [prov, r.repo, triggers.replaceAll(',', ' ')].filter(Boolean).join(' ')
      );
    }
    const state = db.prepare('INSERT OR REPLACE INTO source_state VALUES (?,?,?,?,NULL)');
    for (const s of seed.sources || []) state.run(s.id, s.revision, s.synced, s.count);
    const pluginInsert = db.prepare('INSERT OR REPLACE INTO plugins VALUES (?,?,?,?,?,?,?,?)');
    for (const p of seed.plugins || []) pluginInsert.run(p.id, p.name, p.description, p.source, p.repo, p.file, p.revision, p.version);
    if (seed.curation && typeof seed.curation === 'object') {
      const metaInsert = db.prepare('INSERT OR REPLACE INTO curation_meta VALUES (?,?)');
      for (const [k, v] of Object.entries(seed.curation)) metaInsert.run(k, JSON.stringify(v));
    }
    db.exec('COMMIT');
    invalidateAiCache();
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const groups = [
  ['Design', /design|figma|typography|creative|branding|visual|ui\/ux|ux\b|artwork|css|tailwind|shadcn|animation|gsap|motion|theme/i],
  ['Documents', /pdf|docx|pptx|xlsx|spreadsheet|presentation|document|slides|word\b|markdown|obsidian|diagram|mermaid/i],
  ['Data', /data|analytics|statistics|visualization|sql\b|dashboard|postgres|mongodb|redis|clickhouse|elastic|prisma|supabase|neon|convex|database/i],
  ['AI & ML', /machine learning|llm|model training|hugging face|inference|agent|prompt|mcp\b|rag\b|langchain|embedding|gemini|claude|openai|ai sdk|pytorch|nvidia/i],
  ['Games & 3D', /unity|unreal|blender|3d\b|three\.?js|webgl|shader|pixi|game development|gamedev/i],
  ['Business', /marketing|sales|finance|business|productivity|campaign|customer|seo\b|stripe|shopify|ecommerce|revops|growth|slack/i],
  ['Research', /research|literature|citation|academic|paper\b|scraping|firecrawl|crawl|browser/i],
  ['Security', /security|audit|vulnerability|auth|oauth|clerk|pentest|ctf|cryptograph|trail of bits/i],
  ['Cloud & DevOps', /cloudflare|aws\b|azure|docker|kubernetes|terraform|hashicorp|ci\/cd|deploy|grafana|sentry|observability|netlify|vercel|serverless|workers/i],
  ['Development', /code|react|typescript|javascript|python|software|web|developer|api\b|testing|development|next\.?js|vue|angular|flutter|swift|ios|rust|golang|dotnet|playwright|expo|git\b/i],
  ['Writing', /writing|copywriting|editorial|content|documentation|writer|blog|readme/i],
];

export function categorize(name, description, file) {
  const title = String(name || '').replace(/[-_]/g, ' ');
  return groups.find(([, re]) => re.test(title))?.[0]
    || groups.find(([, re]) => re.test(String(description || '')))?.[0]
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

export async function syncSource(source, installLookup = new Map()) {
  await mkdir(cacheRoot, { recursive: true });
  const tmp = await mkdtemp(path.join(cacheRoot, source.id + '-'));
  const dest = path.join(cacheRoot, source.id);
  try {
    const headers = {
      'User-Agent': 'DeepSkills',
      Accept: 'application/vnd.github+json',
      ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
    };
    let revision = 'main';
    let archive;
    const response = await fetch('https://api.github.com/repos/' + source.repo + '/commits/HEAD', {
      headers, signal: AbortSignal.timeout(30000)
    });
    if (response.ok) {
      const sha = (await response.json()).sha;
      if (/^[a-f0-9]{40}$/.test(sha)) revision = sha;
      archive = await fetch('https://codeload.github.com/' + source.repo + '/tar.gz/' + revision, { signal: AbortSignal.timeout(180000) });
    }
    if (!archive?.ok) {
      for (const branch of ['main', 'master', 'canary']) {
        archive = await fetch('https://codeload.github.com/' + source.repo + '/tar.gz/' + branch, { signal: AbortSignal.timeout(180000) });
        if (archive.ok) { revision = branch; break; }
      }
    }
    if (!archive?.ok) throw new Error('Source download failed: ' + (archive?.status || response.status));
    const extracted = path.join(tmp, 'extracted');
    await mkdir(extracted);
    await extractArchive(Buffer.from(await archive.arrayBuffer()), extracted);
    const folders = await readdir(extracted, { withFileTypes: true });
    const root = path.join(extracted, folders.find(e => e.isDirectory()).name);

    const candidates = [];
    for (const file of await walk(root)) {
      const content = await readFile(path.join(root, file), 'utf8');
      const m = metadata(content);
      if (!m) continue;
      const slug = canonicalSlug(m.name);
      const parent = path.posix.basename(path.posix.dirname(file));
      const installs = installLookup.get(`${source.repo.toLowerCase()}/${slug}`)
        || installLookup.get(`${source.repo.toLowerCase()}/${parent.toLowerCase()}`)
        || 0;
      const quality = evaluateSkill({ name: m.name, description: m.description, repo: source.repo, file, installs }, content);
      if (!quality.accepted) continue;
      const id = createHash('sha256').update(source.repo + ':' + file).digest('hex').slice(0, 20);
      candidates.push({
        id,
        name: m.name,
        canonical_slug: quality.slug,
        description: m.description.slice(0, 4000),
        category: categorize(m.name, m.description, file),
        source: source.id,
        provider: source.provider || resolveProvider(source.id, source.repo),
        repo: source.repo,
        file,
        revision,
        updated: new Date().toISOString(),
        quality_score: quality.score,
        quality_tier: quality.tier,
        installs,
        verified: quality.verified,
        trending: quality.trending,
        word_count: quality.wordCount,
        token_estimate: quality.tokenEstimate,
        content_hash: quality.contentHash,
        digest: quality.digest,
        triggers: quality.triggers.join(','),
        content,
        distilled: quality.distilled,
        _simhash: quality.simhash,
      });
    }
    if (!candidates.length) throw new Error('No high-quality skills found');
    const { kept: rows } = deduplicateSkills(candidates);

    const backup = dest + '.previous';
    await rm(backup, { recursive: true, force: true });
    try { await rename(dest, backup); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    try { await rename(root, dest); } catch (e) { try { await rename(backup, dest); } catch {} throw e; }
    await indexPlugins(db, dest, source, revision);

    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM skill_contents WHERE id IN (SELECT id FROM skills WHERE source=?)').run(source.id);
      db.prepare('DELETE FROM skill_search WHERE id IN (SELECT id FROM skills WHERE source=?)').run(source.id);
      db.prepare('DELETE FROM skills WHERE source=?').run(source.id);
      for (const r of rows) upsertSkillRow(r);
      db.prepare('INSERT OR REPLACE INTO source_state VALUES (?,?,?,?,NULL)').run(source.id, revision, new Date().toISOString(), rows.length);
      db.exec('COMMIT');
      invalidateAiCache();
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    await rm(backup, { recursive: true, force: true });
    return rows.length;
  } catch (e) {
    db.prepare('INSERT INTO source_state(id,error) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET error=excluded.error').run(source.id, String(e.message).slice(0, 500));
    throw e;
  } finally { await rm(tmp, { recursive: true, force: true }); }
}

export function getSkill(id) {
  return db.prepare(`SELECT ${SKILL_LIST_COLS} FROM skills s WHERE s.id=?`).get(id)
    || lookupSkillFast(db, id);
}

export async function skillContent(skill) {
  if (!skill) throw new Error('Skill not found');
  const cached = db.prepare('SELECT content FROM skill_contents WHERE id=?').get(skill.id);
  if (cached?.content) return cached.content;

  const state = db.prepare('SELECT revision FROM source_state WHERE id=?').get(skill.source);
  if (state?.revision === skill.revision) {
    try {
      const text = await readFile(path.join(cacheRoot, skill.source, skill.file), 'utf8');
      cacheContentLocally(skill, text);
      return text;
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  const response = await fetch('https://raw.githubusercontent.com/' + skill.repo + '/' + skill.revision + '/' + skill.file.split('/').map(encodeURIComponent).join('/'), { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('Could not retrieve the source file');
  const text = await response.text();
  cacheContentLocally(skill, text);
  return text;
}

function cacheContentLocally(skill, text) {
  try {
    const distilled = distillContent(text);
    const digest = skill.digest || buildDigest(skill.name, skill.description, text);
    db.prepare('INSERT OR REPLACE INTO skill_contents (id, content, distilled) VALUES (?,?,?)').run(skill.id, text, distilled);
    db.prepare('UPDATE skills SET has_content=1, token_estimate=?, digest=? WHERE id=?')
      .run(estimateTokens(distilled), digest, skill.id);
  } catch { /* Read-only environments can safely skip write-back. */ }
}

export async function installSkill(skill, workspace) {
  const name = canonicalSlug(skill.name);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new Error('Skill name is not a valid directory name');
  const target = path.join(workspace, '.agents', 'skills', name);
  try { await access(target); throw new Error('A skill with this name is already installed'); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = await mkdtemp(path.join(dataDir, 'install-'));
  try {
    let root = path.join(cacheRoot, skill.source);
    const state = db.prepare('SELECT revision FROM source_state WHERE id=?').get(skill.source);
    if (state?.revision === skill.revision && existsSync(path.join(root, skill.file))) {
      await cp(path.dirname(path.join(root, skill.file)), target, { recursive: true, errorOnExist: true, force: false });
    } else {
      const cached = db.prepare('SELECT content FROM skill_contents WHERE id=?').get(skill.id);
      if (cached?.content) {
        await mkdir(target, { recursive: true });
        await writeFile(path.join(target, 'SKILL.md'), cached.content, 'utf8');
      } else {
        const response = await fetch('https://codeload.github.com/' + skill.repo + '/tar.gz/' + skill.revision, { signal: AbortSignal.timeout(180000) });
        if (!response.ok) throw new Error('Could not retrieve the source snapshot');
        await extractArchive(Buffer.from(await response.arrayBuffer()), temporary);
        root = path.join(temporary, (await readdir(temporary, { withFileTypes: true })).find(e => e.isDirectory()).name);
        await cp(path.dirname(path.join(root, skill.file)), target, { recursive: true, errorOnExist: true, force: false });
      }
    }
    db.prepare('INSERT OR REPLACE INTO installs VALUES (?,?,?)').run(skill.id, target, new Date().toISOString());
  } finally { await rm(temporary, { recursive: true, force: true }); }
  return target;
}

export async function installSkillsBatch(skillRefs, workspace) {
  const installed = [];
  const skipped = [];
  const errors = [];
  for (const ref of skillRefs) {
    const skill = typeof ref === 'string' ? getSkill(ref) : ref;
    if (!skill) { errors.push({ ref, error: 'Skill not found' }); continue; }
    try {
      const target = await installSkill(skill, workspace);
      installed.push({ id: skill.id, name: skill.name, target });
    } catch (e) {
      if (/already installed/i.test(e.message)) skipped.push({ id: skill.id, name: skill.name, reason: e.message });
      else errors.push({ id: skill.id, name: skill.name, error: e.message });
    }
  }
  return { installed, skipped, errors };
}

export function search({
  q = '',
  category = '',
  source = '',
  provider = '',
  tier = '',
  minQuality = 0,
  trending = false,
  verified = false,
  favorites = false,
  sort = 'featured',
  offset = 0,
  limit = 30,
} = {}) {
  const where = [], args = [];
  const tokens = String(q).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  let join = '';
  let order = 's.quality_score DESC, s.installs DESC, s.verified DESC, s.name COLLATE NOCASE, s.id';
  if (sort === 'trending') order = 's.installs DESC, s.quality_score DESC, s.name COLLATE NOCASE, s.id';
  else if (sort === 'quality') order = 's.quality_score DESC, s.verified DESC, s.installs DESC, s.name COLLATE NOCASE';
  else if (sort === 'name') order = 's.name COLLATE NOCASE, s.quality_score DESC';

  if (tokens.length) {
    join = ' JOIN skill_search ON skill_search.id=s.id';
    where.push('skill_search MATCH ?');
    args.push(tokens.slice(0, 12).map(t => '"' + t + '"*').join(' AND '));
    order = '(bm25(skill_search, 0, 10, 3, 4, 2) - (s.quality_score * 0.04) - (CASE WHEN s.verified=1 THEN 0.5 ELSE 0 END)), s.installs DESC, s.name COLLATE NOCASE';
  }
  if (category) { where.push('s.category=?'); args.push(category); }
  if (source) { where.push('s.source=?'); args.push(source); }
  if (provider) { where.push('lower(s.provider)=lower(?)'); args.push(provider); }
  if (tier) { where.push('s.quality_tier=?'); args.push(tier.toUpperCase()); }
  if (Number(minQuality) > 0) { where.push('s.quality_score>=?'); args.push(Number(minQuality)); }
  if (trending) { where.push('(s.trending=1 OR s.installs>=5000)'); }
  if (verified) { where.push('s.verified=1'); }
  if (favorites) where.push('s.id IN (SELECT id FROM favorites)');

  const from = ' FROM skills s' + join + (where.length ? ' WHERE ' + where.join(' AND ') : '');
  const total = db.prepare('SELECT count(*) AS n' + from).get(...args).n;
  const items = db.prepare(`SELECT ${SKILL_LIST_COLS}, s.id IN (SELECT id FROM favorites) AS favorite${from} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...args, Math.min(100, Math.max(1, limit)), Math.max(0, offset));
  return { total, items };
}

export function recommend(task, limit = 8) {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'create', 'make', 'help',
    'build', 'using', 'have', 'want', 'skill', 'skills', 'task', 'a', 'an', 'to', 'of', 'in', 'my', 'i', 'need', 'how', 'can', 'best',
  ]);
  const words = [...new Set(String(task).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])]
    .filter(w => w.length > 1 && !stop.has(w))
    .slice(0, 12);
  if (!words.length) return [];
  const match = words.map(w => '"' + w + '"*').join(' OR ');
  return db.prepare(`
    SELECT ${SKILL_LIST_COLS},
      (bm25(skill_search, 0, 12, 3, 4, 2) - (s.quality_score * 0.05) - (CASE WHEN s.verified=1 THEN 0.6 ELSE 0 END) - (CASE WHEN s.installs >= 50000 THEN 0.5 ELSE 0 END)) AS score
    FROM skill_search
    JOIN skills s ON s.id=skill_search.id
    WHERE skill_search MATCH ?
    ORDER BY score ASC, s.quality_score DESC, s.installs DESC
    LIMIT ?
  `).all(match, Math.max(1, Math.min(40, limit)));
}

export function getCurationMeta() {
  const rows = db.prepare('SELECT key, value FROM curation_meta').all();
  const out = {};
  for (const r of rows) {
    try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; }
  }
  return out;
}

export function setCurationMeta(obj) {
  const stmt = db.prepare('INSERT OR REPLACE INTO curation_meta VALUES (?,?)');
  for (const [k, v] of Object.entries(obj)) stmt.run(k, JSON.stringify(v));
}

export function stats() {
  const total = db.prepare('SELECT count(*) AS n FROM skills').get().n;
  const cachedLocally = db.prepare('SELECT count(*) AS n FROM skills WHERE has_content=1').get().n;
  const verifiedCount = db.prepare('SELECT count(*) AS n FROM skills WHERE verified=1').get().n;
  const trendingCount = db.prepare('SELECT count(*) AS n FROM skills WHERE trending=1 OR installs>=5000').get().n;
  const avgQuality = Math.round(db.prepare('SELECT coalesce(avg(quality_score), 0) AS n FROM skills').get().n);
  const tiers = Object.fromEntries(
    db.prepare('SELECT quality_tier AS tier, count(*) AS count FROM skills GROUP BY quality_tier').all().map(r => [r.tier, r.count])
  );
  const sourceCounts = new Map(
    db.prepare('SELECT source, count(*) AS count FROM skills GROUP BY source').all().map(r => [r.source, r.count])
  );
  const stateMap = new Map(
    db.prepare('SELECT * FROM source_state').all().map(r => [r.id, r])
  );
  const providerRows = db.prepare(`
    SELECT provider AS name,
           count(*) AS count,
           max(verified) AS verified,
           sum(installs) AS installs,
           round(avg(quality_score)) AS avgQuality
    FROM skills
    WHERE provider != ''
    GROUP BY provider
    ORDER BY verified DESC, count DESC, installs DESC
  `).all().map(p => ({ ...p, color: providerColor(p.name) }));

  return {
    total,
    cachedLocally,
    verifiedCount,
    trendingCount,
    avgQuality,
    tiers,
    categories: db.prepare('SELECT category AS name, count(*) AS count FROM skills GROUP BY category ORDER BY count DESC, category').all(),
    providers: providerRows,
    sources: sources.map(s => {
      const st = stateMap.get(s.id) || {};
      return { ...s, ...st, count: sourceCounts.get(s.id) ?? st.count ?? 0 };
    }),
    favorites: db.prepare('SELECT count(*) AS n FROM favorites').get().n,
    curation: getCurationMeta(),
  };
}

export function aiIndex(options = {}) {
  return buildAllSkillsIndex(db, options);
}

export function aiBatch(options = {}) {
  return readSkillsBatch(db, skillContent, options);
}

export function aiPack(options = {}) {
  return packSkillsForTask(db, recommend, skillContent, options);
}

export function trendingSkills(options = {}) {
  return getTrendingSkills(db, options);
}
