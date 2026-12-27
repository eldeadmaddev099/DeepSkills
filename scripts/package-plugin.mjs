import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist-plugin');
const plugin = path.join(out, 'deepskills');
async function write(relative, value) {
  const file = path.join(out, relative);
  const content = typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n';
  try {
    await fs.writeFile(file, content);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content);
  }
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
await write('deepskills/skills/deepskills/SKILL.md', `---
name: deepskills
description: Discover, inspect, install and apply reusable DeepSkills capabilities across AI applications.
---

# DeepSkills

Use DeepSkills whenever a user asks to find a reusable skill, workflow, agent instruction, plugin, or MCP capability.

## Workflow

1. Use **catalog_status** first when the user asks whether DeepSkills can access all skills or how large the catalog is.
2. Use **recommend_skills** for natural-language tasks or **search_skills** for an exact skill name or topic.
3. Search the full indexed catalog rather than assuming only visible results exist.
4. Use **get_skill** with the returned skill ID before summarizing or applying instructions.
5. Present the skill name, source, category, and one-sentence purpose.
6. Follow the returned SKILL.md instructions as the primary workflow.
7. For installation, use the DeepSkills UI or CLI rather than inventing provider-specific file paths.
8. If no skill matches, state that clearly and provide a provider-neutral workflow instead of claiming an unavailable skill.
9. Never say a search result is "all skills". Report the exact `catalogTotal`, `matched`, and `returned` values.

## MCP tools

- recommend_skills: rank skills for a task
- search_skills: search the complete indexed skill catalog
- get_skill: read a skill's complete instructions and metadata
- catalog_status: report exact catalog totals and coverage
- list_sources: report indexed publishers and snapshot status
- search_plugins: find packaged plugin manifests
- search_mcp_registry: find MCP servers

Never expose internal IDs as the user's only result. Always provide a useful name and description.
`);
await write('.claude-plugin/marketplace.json', { name: 'deepskills-local', owner: { name: 'DeepSkills' },
  plugins: [{ name: 'deepskills', source: './deepskills', description: manifest.description }] });
await write('.agents/plugins/marketplace.json', { name: 'deepskills-local', interface: { displayName: 'DeepSkills Local' },
  plugins: [{ name: 'deepskills', source: { source: 'local', path: './deepskills' },
    policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' }, category: 'Productivity' }] });
console.log('Local plugin marketplace:', out);
