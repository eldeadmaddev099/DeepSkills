import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { parse, modify, applyEdits } from 'jsonc-parser';
import TOML from '@iarna/toml';

async function exists(p) { try { await fs.access(p); return true; } catch { return false; } }
export async function hostDefinitions({ home = os.homedir(), appData = process.env.APPDATA, localData = process.env.LOCALAPPDATA, codexHome = process.env.CODEX_HOME } = {}) {
  if (!appData) appData = path.join(home, 'AppData', 'Roaming');
  if (!localData) localData = path.join(home, 'AppData', 'Local');
  const store = [];
  try {
    for (const dir of await fs.readdir(path.join(localData, 'Packages'))) {
      if (/^Claude_/i.test(dir)) {
        const candidate = path.join(localData, 'Packages', dir, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json');
        if (await exists(path.dirname(candidate))) store.push(candidate);
      }
    }
  } catch {}
  const desktop = path.join(appData, 'Claude', 'claude_desktop_config.json');
  const storeHosts = [...new Set(store)].map((file, index) => ({
    id: 'claude-desktop-store',
    label: 'Claude Desktop (Microsoft Store)',
    file,
    key: 'mcpServers',
  }));
  const openDir = path.join(home, '.config', 'opencode');
  const openJsonc = path.join(openDir, 'opencode.jsonc');
  const openJson = path.join(openDir, 'opencode.json');
  return [
    { id: 'claude-desktop', label: 'Claude Desktop', file: desktop, key: 'mcpServers' },
    ...storeHosts,
    { id: 'claude-code', label: 'Claude Code', file: path.join(home, '.claude.json'), key: 'mcpServers' },
    { id: 'codex', label: 'Codex', file: path.join(codexHome || path.join(home, '.codex'), 'config.toml'), format: 'toml' },
    { id: 'cursor', label: 'Cursor', file: path.join(home, '.cursor', 'mcp.json'), key: 'mcpServers' },
    { id: 'vscode', label: 'VS Code', file: path.join(appData, 'Code', 'User', 'mcp.json'), key: 'servers', type: 'stdio' },
    { id: 'vscode-insiders', label: 'VS Code Insiders', file: path.join(appData, 'Code - Insiders', 'User', 'mcp.json'), key: 'servers', type: 'stdio' },
    { id: 'gemini', label: 'Gemini CLI', file: path.join(home, '.gemini', 'settings.json'), key: 'mcpServers' },
    { id: 'cline', label: 'Cline', file: path.join(home, '.cline', 'data', 'settings', 'cline_mcp_settings.json'), key: 'mcpServers' },
    { id: 'windsurf', label: 'Windsurf', file: path.join(home, '.codeium', 'windsurf', 'mcp_config.json'), key: 'mcpServers' },
    { id: 'opencode', label: 'OpenCode', file: await exists(openJsonc) ? openJsonc : openJson, format: 'opencode' },
  ];
}
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function planConfig(original, host, node, server) {
  if (host.format === 'toml') {
    const parsed = TOML.parse(original || '');
    if (parsed.mcp_servers && !object(parsed.mcp_servers)) throw new Error('Unexpected MCP configuration');
    if (Object.hasOwn(parsed.mcp_servers || {}, 'deepskills')) return null;
    const next = original + (original && !original.endsWith('\n') ? '\n' : '') +
      '\n[mcp_servers.deepskills]\ncommand = ' + JSON.stringify(node) + '\nargs = [' + JSON.stringify(server) + ']\n';
    TOML.parse(next);
    return next;
  }
  const errors = [];
  const text = original || '{}';
  const parsed = parse(text, errors, { allowTrailingComma: true, disallowComments: false });
  if (errors.length || !object(parsed)) throw new Error('Cannot safely read existing JSON configuration');
  let route = [host.key], entry = { command: node, args: [server] };
  if (host.type) entry.type = host.type;
  if (host.format === 'opencode') {
    if (parsed.mcp !== undefined && !object(parsed.mcp)) throw new Error('Unexpected MCP configuration');
    const mcp = parsed.mcp || {};
    const v2 = Object.hasOwn(mcp, 'servers') || Object.keys(mcp).length === 0;
    route = v2 ? ['mcp','servers'] : ['mcp'];
    entry = { type: 'local', command: [node, server] };
  }
  let current = parsed;
  for (const key of route) {
    if (current[key] !== undefined && !object(current[key])) throw new Error('Unexpected MCP configuration');
    current = current[key] || {};
  }
  if (Object.hasOwn(current, 'deepskills')) return null;
  const next = applyEdits(text, modify(text, [...route, 'deepskills'], entry, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
  const check = []; parse(next, check, { allowTrailingComma: true });
  if (check.length) throw new Error('Cannot safely update JSON configuration');
  return next;
}
export async function applyHost(host, node, server, preview = false) {
  let original = '', present = true;
  try { original = await fs.readFile(host.file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; present = false; }
  const next = planConfig(original, host, node, server);
  if (next === null) return { status: 'already configured' };
  if (preview) return { status: 'would connect' };
  await fs.mkdir(path.dirname(host.file), { recursive: true });
  // Recheck before writing so an app's intervening changes are preserved.
  let latest = '', stillPresent = true;
  try { latest = await fs.readFile(host.file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; stillPresent = false; }
  if (latest !== original || stillPresent !== present) throw new Error('Configuration changed during setup; retry');
  let backup;
  if (present) {
    backup = host.file + '.deepskills-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID().slice(0,8) + '.bak';
    await fs.copyFile(host.file, backup, fs.constants.COPYFILE_EXCL);
  }
  const temp = host.file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temp, next, { flag: 'wx', mode: 0o600 });
    await fs.rename(temp, host.file);
  } finally { await fs.rm(temp, { force: true }); }
  return { status: 'connected', backup };
}
