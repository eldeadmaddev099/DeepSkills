import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist-plugin');
const plugin = path.join(out, 'deepskills');
async function write(relative, value) {
  const file = path.join(out, relative);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
}
const manifest = { name: 'deepskills', version: '1.0.0', description: 'Discover and use the DeepSkills catalog.' };
await write('deepskills/.claude-plugin/plugin.json', manifest);
await write('deepskills/.codex-plugin/plugin.json', {
  ...manifest, author: { name: 'DeepSkills' }, mcpServers: './.mcp.json', skills: './skills/',
  interface: { displayName: 'DeepSkills', shortDescription: 'Search the AI skill catalog',
    longDescription: 'Discover skills, skillsets and plugin workflows using the local DeepSkills catalog.',
    developerName: 'DeepSkills', category: 'Productivity', capabilities: ['Read'] }
});
// Local package deliberately points to the installed workspace runtime.
await write('deepskills/.mcp.json', { mcpServers: { deepskills: { command: process.execPath, args: [path.join(root, 'server', 'mcp-entry.mjs')] } } });
await write('deepskills/skills/discover-skills/SKILL.md', `---
name: discover-skills
description: Find relevant reusable workflows in the DeepSkills catalog for a task.
---

Use the DeepSkills MCP tools to discover relevant capabilities.
Start with recommend_skills for a natural-language task or search_skills for a precise query.
Use get_skill with the returned ID to read the selected instructions and source metadata.
Explain which skill you selected and follow the host's normal workflow for using it.
`);
await write('.claude-plugin/marketplace.json', { name: 'deepskills-local', owner: { name: 'DeepSkills' },
  plugins: [{ name: 'deepskills', source: './deepskills', description: manifest.description }] });
await write('.agents/plugins/marketplace.json', { name: 'deepskills-local', interface: { displayName: 'DeepSkills Local' },
  plugins: [{ name: 'deepskills', source: { source: 'local', path: './deepskills' },
    policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' }, category: 'Productivity' }] });
console.log('Local plugin marketplace:', out);
