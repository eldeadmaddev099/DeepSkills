import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import TOML from '@iarna/toml';
import { parse } from 'jsonc-parser';
import { planConfig, applyHost, hostDefinitions } from '../scripts/host-config.mjs';
test('JSONC additions retain existing servers and comments', () => {
  const original = '{\n  // Keep this comment\n  "mcpServers": {"existing": {"command": "example"}}\n}';
  const result = planConfig(original, { key: 'mcpServers' }, 'node', 'server.mjs');
  assert.match(result, /Keep this comment/);
  assert.equal(parse(result).mcpServers.existing.command, 'example');
  assert.deepEqual(parse(result).mcpServers.deepskills.args, ['server.mjs']);
  assert.equal(planConfig(result, { key: 'mcpServers' }, 'other', 'other'), null);
});
test('Codex TOML keeps existing sections and skips collisions', () => {
  const original = 'model = "example"\n[mcp_servers.other]\ncommand = "other"\n';
  const result = planConfig(original, { format: 'toml' }, 'C:\\Program Files\\node.exe', 'I:\\DeepSkills\\server.mjs');
  assert.equal(TOML.parse(result).mcp_servers.other.command, 'other');
  assert.equal(TOML.parse(result).mcp_servers.deepskills.command, 'C:\\Program Files\\node.exe');
  assert.equal(planConfig(result, { format: 'toml' }, 'node', 'server'), null);
});
test('malformed configuration is left unchanged and preview writes nothing', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'deepskills-host-test-'));
  try {
    const host = { file: path.join(dir, 'mcp.json'), key: 'servers', type: 'stdio' };
    assert.equal((await applyHost(host, 'node', 'server', true)).status, 'would connect');
    await assert.rejects(fs.access(host.file));
    await fs.writeFile(host.file, '{ broken');
    await assert.rejects(applyHost(host, 'node', 'server'));
    assert.equal(await fs.readFile(host.file, 'utf8'), '{ broken');
    await fs.writeFile(host.file, '{"servers":{"other":{"command":"x"}}}');
    const result = await applyHost(host, 'node', 'server');
    assert.equal(await fs.readFile(result.backup, 'utf8'), '{"servers":{"other":{"command":"x"}}}');
    assert.equal(parse(await fs.readFile(host.file, 'utf8')).servers.deepskills.type, 'stdio');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
test('OpenCode handles both configuration layouts', async () => {
  const modern = parse(planConfig('{}', { format: 'opencode' }, 'node', 'server'));
  assert.deepEqual(modern.mcp.servers.deepskills.command, ['node','server']);
  const legacy = parse(planConfig('{"mcp":{"other":{"type":"local","command":["x"]}}}', { format: 'opencode' }, 'node', 'server'));
  assert.equal(legacy.mcp.other.type, 'local');
  assert.equal(legacy.mcp.deepskills.type, 'local');
  assert.equal((await hostDefinitions({ home: os.tmpdir(), appData: os.tmpdir(), localData: os.tmpdir() })).length, 10);
});
