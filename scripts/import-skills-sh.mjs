import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { db, dataDir, metadata, categorize } from '../server/catalog.mjs';
import { extractArchive } from '../server/archive.mjs';

const topics = `ai api api-design automation backend bash browser build c cache career canvas cloud code code-review coding collaboration compiler components containers css d3 data database debugging deployment devops discord docker documentation ecommerce elasticsearch email frontend game dev games git github go graphql html infrastructure integration ios java javascript kubernetes linux llm machine-learning markdown marketing mobile mongodb nextjs nodejs observability performance python react redis rest rust sales security seo shell slack sql startup statistics testing typescript ui ux video vite vue web web3 wordpress workflow writing a b c d e f g h i j k l m n o p q r s t u v w x y z`.split(/\s+/);

const limit = Math.max(1, Math.min(100, Number(process.env.SKILLS_SH_LIMIT) || 100));
const maxArchives = Math.max(1, Math.min(100, Number(process.env.SKILLS_SH_ARCHIVES) || 100));
const queryLimit = Math.max(1, Math.min(100, Number(process.env.SKILLS_SH_QUERY_LIMIT) || limit));
const found = new Map();
const discoveredCache = path.resolve(dataDir, 'skills-sh-discovered.json');
try {
  const cached = JSON.parse(await fs.readFile(discoveredCache, 'utf8'));
  for (const item of cached.skills || []) {
    if (item?.source && item?.skillId && item?.name) found.set(`${item.source}/${item.skillId}`, item);
  }
} catch {}

async function searchTopic(topic) {
  const url = `https://www.skills.sh/api/search?q=${encodeURIComponent(topic)}&limit=${queryLimit}`;
  const response = await fetch(url, { headers: { 'User-Agent': 'DeepSkills-Catalog' }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`skills.sh ${topic}: ${response.status}`);
  const data = await response.json();
  for (const item of data.skills || []) {
    if (!item?.source || !item?.skillId || !item?.name) continue;
    const key = `${item.source}/${item.skillId}`;
    if (!found.has(key)) found.set(key, item);
  }
}

if (found.size === 0 || process.env.SKILLS_SH_REFRESH === '1') {
  for (const topic of topics) {
    try { await searchTopic(topic); } catch (error) { console.error(`skipped ${topic}: ${error.message}`); }
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
}

await fs.writeFile(discoveredCache, JSON.stringify({ skills: [...found.values()] }, null, 2) + '\n');

const archiveNames = [...new Set([...found.values()].map(item => item.source))].slice(0, maxArchives);
const rows = [];
let archiveErrors = 0;

for (const repo of archiveNames) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) continue;
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'deepskills-import-'));
  try {
    let archive;
    let branch = 'main';
    for (const candidate of ['main', 'master']) {
      archive = await fetch(`https://codeload.github.com/${repo}/tar.gz/${candidate}`, { signal: AbortSignal.timeout(180000) });
      if (archive.ok) { branch = candidate; break; }
    }
    if (!archive?.ok) throw new Error(`Archive unavailable`);
    const extracted = path.join(tmp, 'extracted');
    await fs.mkdir(extracted);
    await extractArchive(Buffer.from(await archive.arrayBuffer()), extracted);
    const top = (await fs.readdir(extracted, { withFileTypes: true })).find(entry => entry.isDirectory());
    if (!top) throw new Error('Archive root missing');
    const root = path.join(extracted, top.name);

    async function walk(dir) {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && !['.git', 'node_modules', 'dist', 'vendor'].includes(entry.name)) {
          await walk(path.join(dir, entry.name));
        } else if (entry.isFile() && entry.name === 'SKILL.md') {
          const file = path.relative(root, path.join(dir, entry.name)).split(path.sep).join('/');
          const content = await fs.readFile(path.join(root, file), 'utf8');
          const m = metadata(content);
          if (!m) continue;
          const parent = path.posix.basename(path.posix.dirname(file));
          const slug = m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          const registered = [...found.values()].some(item => item.source === repo && (item.skillId === parent || item.skillId === slug));
          if (!registered) continue;
          const id = createHash('sha256').update(repo + ':' + file).digest('hex').slice(0, 20);
          rows.push({ id, name: m.name, description: m.description.slice(0, 4000), category: categorize(m.name, m.description, file), source: repo, repo, file, revision: branch, updated: new Date().toISOString() });
        }
      }
    }
    await walk(root);
  } catch (error) {
    archiveErrors++;
    console.error(`skipped ${repo}: ${error.message}`);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

const unique = new Map();
for (const row of rows) unique.set(row.id, row);
const values = [...unique.values()];

db.exec('BEGIN');
try {
  const insert = db.prepare('INSERT OR REPLACE INTO skills VALUES (?,?,?,?,?,?,?,?,?)');
  const remove = db.prepare('DELETE FROM skill_search WHERE id=?');
  const index = db.prepare('INSERT INTO skill_search VALUES (?,?,?,?,?)');
  for (const row of values) {
    remove.run(row.id);
    insert.run(row.id, row.name, row.description, row.category, row.source, row.repo, row.file, row.revision, row.updated);
    index.run(row.id, row.name, row.description, row.category, row.repo);
  }
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}

await fs.writeFile(path.resolve(dataDir, 'skills-sh-import.json'), JSON.stringify({ discovered: found.size, archives: archiveNames.length, imported: values.length, archiveErrors, topics: topics.length }, null, 2) + '\n');
console.log(JSON.stringify({ discovered: found.size, archives: archiveNames.length, imported: values.length, archiveErrors, topics: topics.length }, null, 2));
