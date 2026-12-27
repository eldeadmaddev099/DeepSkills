import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  db,
  dataDir,
  metadata,
  categorize,
  upsertSkillRow,
  getCurationMeta,
  setCurationMeta,
  aiIndex,
} from '../server/catalog.mjs';
import { evaluateSkill } from '../server/quality.mjs';
import { invalidateAiCache } from '../server/ai-engine.mjs';

console.log('Reading existing skills...');
const rows = db.prepare('SELECT * FROM skills').all();
const existingContents = new Map(
  db.prepare('SELECT id, content, distilled FROM skill_contents').all().map(r => [r.id, r])
);
console.log(`Loaded ${rows.length} rows (${existingContents.size} in skill_contents).`);

// Pull vercel/next.js official skills from canary branch
const extraRows = [];
try {
  console.log('Checking vercel/next.js (canary)...');
  const treeRes = await fetch('https://api.github.com/repos/vercel/next.js/git/trees/canary?recursive=1', {
    headers: { 'User-Agent': 'DeepSkills-Curator', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(20000),
  });
  if (treeRes.ok) {
    const tree = await treeRes.json();
    const paths = (tree.tree || []).filter(n => n.type === 'blob' && /(?:^|\/)SKILL\.md$/.test(n.path)).map(n => n.path);
    console.log(`Found ${paths.length} SKILL.md files in vercel/next.js.`);
    for (const file of paths) {
      const r = await fetch('https://raw.githubusercontent.com/vercel/next.js/canary/' + file.split('/').map(encodeURIComponent).join('/'), {
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) continue;
      const content = await r.text();
      const m = metadata(content);
      if (!m) continue;
      const ev = evaluateSkill({ name: m.name, description: m.description, repo: 'vercel/next.js', file, installs: 35000 }, content);
      if (!ev.accepted) continue;
      const id = createHash('sha256').update('vercel/next.js:' + file).digest('hex').slice(0, 20);
      extraRows.push({
        id,
        name: m.name,
        canonical_slug: ev.slug,
        description: m.description.slice(0, 4000),
        category: categorize(m.name, m.description, file),
        source: 'nextjs',
        provider: 'Vercel',
        repo: 'vercel/next.js',
        file,
        revision: 'canary',
        updated: new Date().toISOString(),
        quality_score: ev.score,
        quality_tier: ev.tier,
        installs: 35000,
        verified: 1,
        trending: 1,
        word_count: ev.wordCount,
        token_estimate: ev.tokenEstimate,
        content_hash: ev.contentHash,
        digest: ev.digest,
        triggers: ev.triggers.join(','),
        content,
        distilled: ev.distilled,
      });
    }
  }
} catch (e) {
  console.log('vercel/next.js fetch skipped:', e.message);
}

console.log('Re-evaluating quality scores and pruning retired/low-quality stubs...');
const kept = [];
const extraReasons = {};
const seenSlugs = new Set();

for (const row of rows) {
  const c = row.content || existingContents.get(row.id)?.content || '';
  const ev = evaluateSkill(
    { name: row.name, description: row.description, repo: row.repo, file: row.file, installs: row.installs || 0 },
    c
  );
  if (!ev.accepted) {
    extraReasons[ev.reason] = (extraReasons[ev.reason] || 0) + 1;
    continue;
  }
  seenSlugs.add(ev.slug);
  kept.push({
    ...row,
    canonical_slug: ev.slug,
    quality_score: ev.score,
    quality_tier: ev.tier,
    verified: ev.verified,
    trending: ev.trending,
    word_count: ev.wordCount,
    token_estimate: ev.tokenEstimate,
    content_hash: ev.contentHash,
    digest: ev.digest,
    triggers: ev.triggers.join(','),
    content: c,
    distilled: ev.distilled,
  });
}

let addedNext = 0;
for (const er of extraRows) {
  if (!seenSlugs.has(er.canonical_slug)) {
    seenSlugs.add(er.canonical_slug);
    kept.push(er);
    addedNext++;
  }
}

const extraRemoved = Object.values(extraReasons).reduce((a, b) => a + b, 0);
const meta = getCurationMeta();
const mergedReasons = { ...(meta.rejectionReasons || {}) };
for (const [k, v] of Object.entries(extraReasons)) mergedReasons[k] = (mergedReasons[k] || 0) + v;

console.log(`Writing ${kept.length} skills into separated metadata + skill_contents tables...`);
db.exec('BEGIN');
try {
  db.exec('DELETE FROM skill_contents');
  db.exec('DELETE FROM skill_search');
  db.exec('DELETE FROM skills');
  for (const r of kept) upsertSkillRow(r);
  if (addedNext > 0) {
    db.prepare('INSERT OR REPLACE INTO source_state VALUES (?,?,?,?,NULL)').run('nextjs', 'canary', new Date().toISOString(), addedNext);
  }
  setCurationMeta({
    ...meta,
    keptCount: kept.length,
    lowQualityRemoved: (meta.lowQualityRemoved || 0) + extraRemoved,
    rejectionReasons: mergedReasons,
    providersCovered: new Set(kept.map(r => r.provider)).size,
  });
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  throw e;
}

console.log('Running VACUUM and PRAGMA optimize...');
db.exec('VACUUM');
db.exec('PRAGMA optimize');
invalidateAiCache();

const micro = aiIndex({ format: 'micro' });
const llms = aiIndex({ format: 'llms' });
await fs.writeFile(path.join(dataDir, 'ai-index.txt'), micro.text + '\n', 'utf8');
await fs.writeFile(path.join(dataDir, 'llms.txt'), llms.text + '\n', 'utf8');

const tiers = kept.reduce((m, r) => { m[r.quality_tier] = (m[r.quality_tier] || 0) + 1; return m; }, {});
console.log(JSON.stringify({
  kept: kept.length,
  addedNext,
  extraRemoved,
  extraReasons,
  tiers,
  microTokens: micro.estimatedTokens,
  microColdMs: micro.elapsedMs,
}, null, 2));
