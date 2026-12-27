import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
export function initPlugins(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS plugins (
    id TEXT PRIMARY KEY, name TEXT, description TEXT, source TEXT, repo TEXT,
    file TEXT, revision TEXT, version TEXT
  )`);
}
export async function indexPlugins(db, root, source, revision) {
  const rows = [];
  async function visit(dir) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory() && !['.git','node_modules','dist'].includes(e.name)) await visit(full);
      else if (e.isFile() && e.name === 'plugin.json' && ['.claude-plugin','.codex-plugin'].includes(path.basename(dir))) {
        try {
          const m = JSON.parse(await readFile(full, 'utf8'));
          if (!m.name || typeof m.name !== 'string') continue;
          const file = path.relative(root, full).split(path.sep).join('/');
          rows.push({ id: createHash('sha256').update(source.repo + ':' + file).digest('hex').slice(0,20),
            name: m.name, description: typeof m.description === 'string' ? m.description : '',
            source: source.id, repo: source.repo, file, revision, version: String(m.version || '') });
        } catch { /* A manifest may be incomplete in an upstream repository. */ }
      }
    }
  }
  await visit(root);
  db.prepare('DELETE FROM plugins WHERE source=?').run(source.id);
  const insert = db.prepare('INSERT OR REPLACE INTO plugins VALUES (?,?,?,?,?,?,?,?)');
  for (const p of rows) insert.run(p.id,p.name,p.description,p.source,p.repo,p.file,p.revision,p.version);
  return rows.length;
}
export function listPlugins(db, query = '') {
  return db.prepare('SELECT * FROM plugins WHERE name LIKE ? OR description LIKE ? ORDER BY name COLLATE NOCASE')
    .all('%' + query + '%', '%' + query + '%');
}
