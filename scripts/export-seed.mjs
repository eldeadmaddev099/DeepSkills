import { mkdir, writeFile } from 'node:fs/promises';
import { db } from '../server/catalog.mjs';
import { sources } from '../server/sources.mjs';
const skills = db.prepare('SELECT * FROM skills ORDER BY source, name').all();
const states = db.prepare('SELECT * FROM source_state WHERE revision IS NOT NULL').all()
  .filter(s => sources.some(source => source.id === s.id))
  .map(({ id, revision, synced, count }) => ({ id, revision, synced, count }));
await mkdir('catalog', { recursive: true });
const plugins = db.prepare('SELECT * FROM plugins ORDER BY source, name').all();
await writeFile('catalog/seed.json', JSON.stringify({ skills, sources: states, plugins }, null, 2) + '\n');
console.log('Exported', skills.length, 'skill metadata records');
