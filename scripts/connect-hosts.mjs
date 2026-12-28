import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import { hostDefinitions, applyHost } from './host-config.mjs';
import { theme, color, printBanner } from './cli-theme.mjs';
import { mcpHub, discoverHostMcpServers, loadHubConfig } from '../server/mcp-hub.mjs';
import { stats } from '../server/catalog.mjs';

const args = process.argv.slice(2);
const preview = args.includes('--preview');
const all = args.includes('--all');
const skipHubImport = args.includes('--no-hub-import');
const detected = new Set((args.find(a => a.startsWith('--detected=')) || '').slice(11).split(',').filter(Boolean));
const selected = new Set((args.find(a => a.startsWith('--hosts=')) || '').slice(8).split(',').map(v => v.trim().toLowerCase()).filter(Boolean));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = path.join(root, 'server', 'mcp-entry.mjs');
await fs.access(server);

try {
  const columns = process.stdout.columns || 80;
  const banner = await fs.readFile(path.join(root, 'banner.txt'), 'utf8');
  printBanner(banner, columns);
  console.log(color('  UNIVERSAL MCP + SKILLS HUB SETUP', theme.violetStrong));
} catch {}
console.log(color('  ' + (preview ? 'PREVIEW MODE' : 'CONNECTING HOSTS & UNIFIED MCP HUB'), theme.yellow));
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
    console.log(color('  ' + marker, markerColor) + color('  ' + host.label.padEnd(34), theme.text) + color(result.status, markerColor));
    if (result.backup) console.log(color('     backup  ' + result.backup, theme.muted));
  } catch (e) {
    skipped++;
    console.error('  !  ' + host.label.padEnd(34) + 'skipped - ' + e.message);
    process.exitCode = 1;
  }
}

// Auto-import detected upstream MCP servers from local AI apps into DeepSkills Unified MCP Hub
let hubImported = 0;
let hubPlanned = 0;
let hubExisting = 0;
if (!skipHubImport) {
  console.log('');
  console.log(color('  UNIFIED MCP HUB', theme.violetStrong));
  if (preview) {
    const existing = await loadHubConfig();
    const discovered = await discoverHostMcpServers();
    for (const item of discovered) {
      if (Object.hasOwn(existing.servers, item.name)) {
        hubExisting++;
        console.log(color('  =', theme.muted) + color('  ' + item.name.padEnd(23), theme.text) + color('already in hub', theme.muted));
      } else {
        hubPlanned++;
        console.log(color('  ~', theme.yellow) + color('  ' + item.name.padEnd(23), theme.text) + color(`would import from ${item.host} (${item.transport})`, theme.yellow));
      }
    }
    if (!discovered.length) {
      console.log(color('  =', theme.muted) + color('  No external host MCP servers detected yet (use `npm run cli -- hub add` anytime).', theme.muted));
    }
  } else {
    const res = await mcpHub.importFromHosts();
    hubImported = res.importedCount;
    hubExisting = res.skipped.filter(s => s.reason === 'already registered').length;
    for (const item of res.imported) {
      console.log(color('  +', theme.green) + color('  ' + item.name.padEnd(23), theme.text) + color(`imported from ${item.host} (${item.transport})`, theme.green));
    }
    for (const item of res.skipped.filter(s => s.reason === 'already registered')) {
      console.log(color('  =', theme.muted) + color('  ' + item.name.padEnd(23), theme.text) + color('already in hub', theme.muted));
    }
    if (!res.importedCount && !hubExisting) {
      console.log(color('  =', theme.muted) + color('  No external host MCP servers detected yet (use `npm run cli -- hub add` anytime).', theme.muted));
    }
  }
}

let catalogTotal = 0;
try { catalogTotal = stats().total; } catch {}

console.log('');
console.log(color('  Hosts    ', theme.violetStrong) + color(connected + ' connected', theme.green) + '  /  ' + color(planned + ' to connect', theme.yellow) + '  /  ' + color(skipped + ' unchanged or skipped', theme.muted));
if (!skipHubImport) {
  console.log(color('  MCP Hub  ', theme.violetStrong) + color(hubImported + ' imported', theme.green) + '  /  ' + color(hubPlanned + ' to import', theme.yellow) + '  /  ' + color(hubExisting + ' already in hub', theme.muted));
}
if (catalogTotal) {
  console.log(color('  Skills   ', theme.violetStrong) + color(catalogTotal.toLocaleString() + ' curated high-quality skills ready via ONE DeepSkills MCP', theme.text));
}
console.log(color('  Restart affected apps to load DeepSkills.', theme.text));
console.log('');
