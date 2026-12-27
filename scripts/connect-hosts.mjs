import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import { hostDefinitions, applyHost } from './host-config.mjs';
import { theme, color, printBanner } from './cli-theme.mjs';
const args = process.argv.slice(2);
const preview = args.includes('--preview');
const all = args.includes('--all');
const detected = new Set((args.find(a => a.startsWith('--detected=')) || '').slice(11).split(',').filter(Boolean));
const selected = new Set((args.find(a => a.startsWith('--hosts=')) || '').slice(8).split(',').map(v => v.trim().toLowerCase()).filter(Boolean));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = path.join(root, 'server', 'mcp-entry.mjs');
await fs.access(server);
try {
  const columns = process.stdout.columns || 80;
  const banner = await fs.readFile(path.join(root, 'banner.txt'), 'utf8');
  printBanner(banner, columns);
  console.log(color('  UNIVERSAL MCP SETUP', theme.violetStrong));
} catch {}
console.log(color('  ' + (preview ? 'PREVIEW MODE' : 'CONNECTING HOSTS'), theme.yellow));
console.log('');
const hosts = await hostDefinitions();
let connected = 0;
let planned = 0;
let skipped = 0;
for (const host of hosts) {
  let present = false;
  try { await fs.access(host.file); present = true; } catch {}
  const selectedHost = selected.size && [...selected].some(value => host.id.toLowerCase() === value || host.label.toLowerCase() === value);
  if (!all && !selectedHost && !present && !detected.has(host.id)) continue;
  try {
    const result = await applyHost(host, process.execPath, server, preview);
    if (result.status === 'would connect') planned++;
    if (result.status === 'connected') connected++;
    if (result.status === 'already configured') skipped++;
    const marker = result.status === 'connected' ? '+' : result.status === 'already configured' ? '=' : '~';
    const markerColor = result.status === 'connected' ? theme.green : result.status === 'already configured' ? theme.muted : theme.yellow;
    console.log(color('  ' + marker, markerColor) + color('  ' + host.label.padEnd(21), theme.text) + color(result.status, markerColor));
    if (result.backup) console.log(color('     backup  ' + result.backup, theme.muted));
  } catch (e) {
    skipped++;
    console.error('  !  ' + host.label.padEnd(18) + 'skipped - ' + e.message);
    process.exitCode = 1;
  }
}
console.log('');
console.log(color('  Summary  ', theme.violetStrong) + color(connected + ' connected', theme.green) + '  /  ' + color(planned + ' to connect', theme.yellow) + '  /  ' + color(skipped + ' unchanged or skipped', theme.muted));
console.log(color('  Restart affected apps to load DeepSkills.', theme.text));
console.log('');
