import { mkdir, writeFile } from 'node:fs/promises';
import { db, publicCurationMeta } from '../server/catalog.mjs';
import { sources } from '../server/sources.mjs';

const skills = db.prepare(`
  SELECT id, name, canonical_slug, description, digest, triggers,
         category, source, provider, repo, file, revision, updated,
         quality_score, quality_tier, installs, verified, trending,
         word_count, token_estimate, content_hash
  FROM skills
  ORDER BY quality_score DESC, installs DESC, name COLLATE NOCASE
`).all();

const configuredIds = new Set(sources.map(s => s.id));
const states = db.prepare('SELECT id, revision, synced, count FROM source_state WHERE revision IS NOT NULL').all()
  .filter(s => configuredIds.has(s.id) && s.count > 0);

await mkdir('catalog', { recursive: true });
const plugins = db.prepare('SELECT * FROM plugins ORDER BY source, name').all();
const curation = publicCurationMeta();

await writeFile(
  'catalog/seed.json',
  JSON.stringify({ skills, sources: states, plugins, curation }) + '\n'
);
console.log('Exported', skills.length, 'curated high-quality skill metadata records across', states.length, 'sources');
