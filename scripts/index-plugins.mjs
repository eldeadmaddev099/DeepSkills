import path from 'node:path';
import { db, dataDir } from '../server/catalog.mjs';
import { sources } from '../server/sources.mjs';
import { indexPlugins } from '../server/plugins.mjs';
for (const source of sources) {
  const state = db.prepare('SELECT revision FROM source_state WHERE id=?').get(source.id);
  if (!state?.revision) continue;
  console.log(source.id, await indexPlugins(db, path.join(dataDir, 'sources', source.id), source, state.revision));
}
