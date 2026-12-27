import { sources } from './sources.mjs';
import { syncSource } from './catalog.mjs';
const selected = process.argv.slice(2);
for (const source of sources.filter(s => !selected.length || selected.includes(s.id))) {
  try { console.log(source.id, await syncSource(source), 'skills indexed'); }
  catch (e) { console.error(source.id, e.message); process.exitCode = 1; }
}
