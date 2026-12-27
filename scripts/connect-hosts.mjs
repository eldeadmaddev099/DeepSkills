import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import { hostDefinitions, applyHost } from './host-config.mjs';
const args = process.argv.slice(2);
const preview = args.includes('--preview');
const detected = new Set((args.find(a => a.startsWith('--detected=')) || '').slice(11).split(',').filter(Boolean));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = path.join(root, 'server', 'mcp-entry.mjs');
await fs.access(server);
const hosts = await hostDefinitions();
for (const host of hosts) {
  let present = false;
  try { await fs.access(host.file); present = true; } catch {}
  if (!present && !detected.has(host.id)) continue;
  try {
    const result = await applyHost(host, process.execPath, server, preview);
    console.log(host.label + ': ' + result.status + '  ' + host.file);
    if (result.backup) console.log('  Backup: ' + result.backup);
  } catch (e) { console.error(host.label + ': skipped — ' + e.message); process.exitCode = 1; }
}
if (!detected.size) console.log('Only existing configuration files were considered.');
console.log('Restart the affected apps to load DeepSkills. Web-only services require their own connector setup.');
