import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { parse as parseJsonc } from 'jsonc-parser';
import TOML from '@iarna/toml';
import { dataDir } from './catalog.mjs';
import { hostDefinitions } from '../scripts/host-config.mjs';

const HUB_PROTOCOL = '2025-06-18';
const DEFAULT_TIMEOUT_MS = 20000;

export function hubConfigPath() {
  return path.join(dataDir, 'mcp-hub.json');
}

function isSelfServer(name, spec = {}) {
  if (String(name || '').trim().toLowerCase() === 'deepskills') return true;
  const joined = [spec.command || '', ...(Array.isArray(spec.args) ? spec.args : []), spec.url || ''].join(' ').toLowerCase();
  return /deepskills[\\/]+server[\\/]+mcp(?:-entry)?\.mjs/.test(joined);
}

function sanitizeServerForOutput(name, spec, runtime) {
  return {
    name,
    transport: spec.url ? 'http' : 'stdio',
    description: spec.description || '',
    command: spec.command || undefined,
    args: Array.isArray(spec.args) ? spec.args : undefined,
    url: spec.url || undefined,
    envKeys: spec.env && typeof spec.env === 'object' ? Object.keys(spec.env) : [],
    status: runtime?.connected ? 'running' : 'idle',
    cachedTools: runtime?.tools ? runtime.tools.length : null,
  };
}

export async function loadHubConfig() {
  try {
    const raw = await fs.readFile(hubConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.servers && typeof parsed.servers === 'object') {
      return parsed;
    }
  } catch {}
  return { servers: {} };
}

export async function saveHubConfig(config) {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(hubConfigPath(), JSON.stringify(config, null, 2) + '\n', 'utf8');
}

class StdioUpstreamClient {
  constructor(name, spec) {
    this.name = name;
    this.spec = spec;
    this.child = null;
    this.nextId = 1;
    this.pending = new Map();
    this.connected = false;
    this.tools = null;
  }

  async ensureConnected() {
    if (this.connected && this.child && !this.child.killed && this.child.exitCode === null) return;
    this.close();
    const child = spawn(this.spec.command, Array.isArray(this.spec.args) ? this.spec.args : [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ...(this.spec.env || {}) },
      cwd: this.spec.cwd || undefined,
      windowsHide: true,
    });
    this.child = child;
    this.stderrBuf = '';
    child.stderr?.on('data', chunk => {
      this.stderrBuf = (this.stderrBuf + chunk.toString()).slice(-2000);
    });
    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', line => {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('{')) return;
      try {
        const msg = JSON.parse(trimmed);
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const entry = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) entry.reject(new Error(msg.error.message || 'Upstream MCP error'));
          else entry.resolve(msg.result);
        }
      } catch { /* Ignore non-JSON stdout lines from noisy upstream servers. */ }
    });
    child.on('exit', code => {
      this.connected = false;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error(`Upstream MCP "${this.name}" exited (code ${code}): ${this.stderrBuf.trim() || 'no stderr'}`));
      }
      this.pending.clear();
    });
    child.on('error', err => {
      this.connected = false;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(err);
      }
      this.pending.clear();
    });

    await this.request('initialize', {
      protocolVersion: HUB_PROTOCOL,
      capabilities: {},
      clientInfo: { name: 'deepskills-hub', version: '2.0.0' },
    });
    this.notify('notifications/initialized', {});
    this.connected = true;
  }

  notify(method, params) {
    if (!this.child?.stdin?.writable) return;
    this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  request(method, params = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      if (!this.child?.stdin?.writable) return reject(new Error(`Upstream MCP "${this.name}" stdin closed`));
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Upstream MCP "${this.name}" timed out on ${method} (${timeoutMs}ms)`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  async listTools(refresh = false) {
    await this.ensureConnected();
    if (!refresh && Array.isArray(this.tools)) return this.tools;
    const res = await this.request('tools/list', {});
    this.tools = Array.isArray(res?.tools) ? res.tools : [];
    return this.tools;
  }

  async callTool(toolName, args = {}) {
    await this.ensureConnected();
    return this.request('tools/call', { name: toolName, arguments: args || {} }, 60000);
  }

  close() {
    this.connected = false;
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Upstream connection closed'));
    }
    this.pending.clear();
    if (this.child && !this.child.killed) {
      try { this.child.kill(); } catch {}
    }
    this.child = null;
  }
}

class HttpUpstreamClient {
  constructor(name, spec) {
    this.name = name;
    this.spec = spec;
    this.nextId = 1;
    this.sessionId = null;
    this.connected = false;
    this.tools = null;
  }

  async postRpc(method, params = {}, isNotification = false, timeoutMs = DEFAULT_TIMEOUT_MS) {
    const body = isNotification
      ? { jsonrpc: '2.0', method, params }
      : { jsonrpc: '2.0', id: this.nextId++, method, params };
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(this.spec.headers || {}),
      ...(this.sessionId ? { 'Mcp-Session-Id': this.sessionId } : {}),
    };
    const res = await fetch(this.spec.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const sid = res.headers.get('mcp-session-id');
    if (sid) this.sessionId = sid;
    if (!res.ok) throw new Error(`HTTP MCP "${this.name}" returned ${res.status}`);
    if (isNotification) return null;
    const ct = res.headers.get('content-type') || '';
    const text = await res.text();
    let msg = null;
    if (ct.includes('text/event-stream')) {
      for (const line of text.split(/\r?\n/)) {
        if (line.startsWith('data:')) {
          try {
            const parsed = JSON.parse(line.slice(5).trim());
            if (parsed.id === body.id || parsed.result || parsed.error) msg = parsed;
          } catch {}
        }
      }
    } else if (text.trim()) {
      msg = JSON.parse(text);
    }
    if (msg?.error) throw new Error(msg.error.message || 'HTTP MCP error');
    return msg?.result ?? {};
  }

  async ensureConnected() {
    if (this.connected) return;
    await this.postRpc('initialize', {
      protocolVersion: HUB_PROTOCOL,
      capabilities: {},
      clientInfo: { name: 'deepskills-hub', version: '2.0.0' },
    });
    try { await this.postRpc('notifications/initialized', {}, true, 5000); } catch {}
    this.connected = true;
  }

  async listTools(refresh = false) {
    await this.ensureConnected();
    if (!refresh && Array.isArray(this.tools)) return this.tools;
    const res = await this.postRpc('tools/list', {});
    this.tools = Array.isArray(res?.tools) ? res.tools : [];
    return this.tools;
  }

  async callTool(toolName, args = {}) {
    await this.ensureConnected();
    return this.postRpc('tools/call', { name: toolName, arguments: args || {} }, false, 60000);
  }

  close() {
    this.connected = false;
    this.sessionId = null;
  }
}

export class McpHub {
  constructor() {
    this.clients = new Map();
    const cleanup = () => this.closeAll();
    process.once('exit', cleanup);
    process.once('SIGINT', cleanup);
    process.once('SIGTERM', cleanup);
  }

  async getClient(name) {
    const config = await loadHubConfig();
    const spec = config.servers[name];
    if (!spec) throw new Error(`MCP server "${name}" is not registered in DeepSkills Hub. Register it with hub_register_server first.`);
    if (isSelfServer(name, spec)) throw new Error('DeepSkills cannot proxy to itself.');
    let client = this.clients.get(name);
    if (!client) {
      client = spec.url ? new HttpUpstreamClient(name, spec) : new StdioUpstreamClient(name, spec);
      this.clients.set(name, client);
    }
    return client;
  }

  async listServers({ scanHostConfigs = false } = {}) {
    const config = await loadHubConfig();
    const registered = Object.entries(config.servers).map(([name, spec]) =>
      sanitizeServerForOutput(name, spec, this.clients.get(name))
    );
    const result = {
      configPath: hubConfigPath(),
      registeredCount: registered.length,
      servers: registered,
    };
    if (scanHostConfigs) {
      result.discoveredFromHosts = await discoverHostMcpServers();
    }
    return result;
  }

  async registerServer({ name, command, args = [], env, cwd, url, headers, description = '' }) {
    const cleanName = String(name || '').trim();
    if (!/^[a-zA-Z0-9._-]{1,64}$/.test(cleanName)) {
      throw new Error('Server name must be 1-64 alphanumeric, dot, underscore, or hyphen characters.');
    }
    if (!command && !url) {
      throw new Error('Provide either "command" (for stdio MCP) or "url" (for HTTP MCP).');
    }
    const spec = url
      ? { url: String(url), ...(headers ? { headers } : {}), description: String(description || '') }
      : { command: String(command), args: Array.isArray(args) ? args.map(String) : [], ...(env ? { env } : {}), ...(cwd ? { cwd: String(cwd) } : {}), description: String(description || '') };
    if (isSelfServer(cleanName, spec)) {
      throw new Error('Cannot register DeepSkills itself as an upstream hub server.');
    }
    const config = await loadHubConfig();
    if (this.clients.has(cleanName)) {
      this.clients.get(cleanName).close();
      this.clients.delete(cleanName);
    }
    config.servers[cleanName] = spec;
    await saveHubConfig(config);
    return sanitizeServerForOutput(cleanName, spec, null);
  }

  async removeServer(name) {
    const cleanName = String(name || '').trim();
    const config = await loadHubConfig();
    if (!Object.hasOwn(config.servers, cleanName)) {
      return { removed: false, name: cleanName };
    }
    if (this.clients.has(cleanName)) {
      this.clients.get(cleanName).close();
      this.clients.delete(cleanName);
    }
    delete config.servers[cleanName];
    await saveHubConfig(config);
    return { removed: true, name: cleanName };
  }

  async listTools({ server = '', query = '', refresh = false } = {}) {
    const config = await loadHubConfig();
    const targetNames = server
      ? [String(server)]
      : Object.keys(config.servers);

    const tools = [];
    const errors = [];
    const q = String(query || '').trim().toLowerCase();

    await Promise.all(targetNames.map(async (name) => {
      try {
        const client = await this.getClient(name);
        const list = await client.listTools(Boolean(refresh));
        for (const t of list) {
          const entry = {
            server: name,
            name: t.name,
            qualifiedName: `${name}/${t.name}`,
            description: t.description || '',
            inputSchema: t.inputSchema || { type: 'object', properties: {} },
          };
          if (!q || `${entry.server} ${entry.name} ${entry.description}`.toLowerCase().includes(q)) {
            tools.push(entry);
          }
        }
      } catch (e) {
        errors.push({ server: name, error: e.message });
      }
    }));

    return {
      serversQueried: targetNames.length,
      toolCount: tools.length,
      tools,
      ...(errors.length ? { errors } : {}),
    };
  }

  async callTool({ server, tool, arguments: args = {} }) {
    const serverName = String(server || '').trim();
    const toolName = String(tool || '').trim();
    if (!serverName || !toolName) {
      throw new Error('Both "server" and "tool" are required.');
    }
    const client = await this.getClient(serverName);
    const result = await client.callTool(toolName, args || {});
    return { server: serverName, tool: toolName, result };
  }

  async importFromHosts() {
    const found = await discoverHostMcpServers();
    const config = await loadHubConfig();
    const imported = [];
    const skipped = [];
    for (const item of found) {
      if (isSelfServer(item.name, item.spec)) {
        skipped.push({ name: item.name, reason: 'self' });
        continue;
      }
      if (Object.hasOwn(config.servers, item.name)) {
        skipped.push({ name: item.name, reason: 'already registered' });
        continue;
      }
      config.servers[item.name] = item.spec;
      imported.push({ name: item.name, host: item.host, transport: item.spec.url ? 'http' : 'stdio' });
    }
    await saveHubConfig(config);
    return { importedCount: imported.length, skippedCount: skipped.length, imported, skipped };
  }

  closeAll() {
    for (const client of this.clients.values()) client.close();
    this.clients.clear();
  }
}

export async function discoverHostMcpServers() {
  const hosts = await hostDefinitions();
  const discovered = [];
  const seen = new Set();

  for (const host of hosts) {
    let raw;
    try { raw = await fs.readFile(host.file, 'utf8'); } catch { continue; }
    let entries = {};
    try {
      if (host.format === 'toml') {
        const parsed = TOML.parse(raw);
        entries = parsed.mcp_servers || {};
      } else {
        const parsed = parseJsonc(raw, [], { allowTrailingComma: true });
        if (host.format === 'opencode') entries = parsed?.mcp?.servers || parsed?.mcp || {};
        else entries = parsed?.[host.key] || {};
      }
    } catch { continue; }

    for (const [name, cfg] of Object.entries(entries || {})) {
      if (!cfg || typeof cfg !== 'object') continue;
      let spec = null;
      if (typeof cfg.url === 'string' || typeof cfg.serverUrl === 'string') {
        spec = { url: cfg.url || cfg.serverUrl, description: `Imported from ${host.label}` };
      } else if (Array.isArray(cfg.command) && cfg.command.length) {
        spec = { command: String(cfg.command[0]), args: cfg.command.slice(1).map(String), description: `Imported from ${host.label}` };
      } else if (typeof cfg.command === 'string') {
        spec = { command: cfg.command, args: Array.isArray(cfg.args) ? cfg.args.map(String) : [], ...(cfg.env ? { env: cfg.env } : {}), description: `Imported from ${host.label}` };
      }
      if (!spec || isSelfServer(name, spec) || seen.has(name)) continue;
      seen.add(name);
      discovered.push({
        name,
        host: host.label,
        transport: spec.url ? 'http' : 'stdio',
        command: spec.command,
        args: spec.args,
        url: spec.url,
        envKeys: spec.env ? Object.keys(spec.env) : [],
        spec,
      });
    }
  }
  return discovered;
}

export const mcpHub = new McpHub();
