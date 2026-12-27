import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist-plugin');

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

const skillDoc = await fs.readFile(path.join(root, '.agents', 'skills', 'deepskills', 'SKILL.md'), 'utf8');
const manifest = {
  name: 'deepskills',
  version: '2.0.0',
  description: 'High-quality deduplicated AI skill catalog with instant all-at-once and batch AI reading.',
};

await write('deepskills/.claude-plugin/plugin.json', manifest);
await write('deepskills/.codex-plugin/plugin.json', {
  ...manifest,
  author: { name: 'DeepSkills' },
  mcpServers: './.mcp.json',
  skills: './skills/',
  interface: {
    displayName: 'DeepSkills',
    shortDescription: 'Fast AI-native skill catalog & batch reader',
    longDescription: 'Discover, fast-read all curated skills at once, pack task context, and install high-quality capabilities across Claude, Codex, Cursor, Gemini, and every provider.',
    developerName: 'DeepSkills',
    category: 'Productivity',
    capabilities: ['Read'],
  },
});

// Local package deliberately points to the installed workspace runtime.
await write('deepskills/.mcp.json', {
  mcpServers: {
    deepskills: {
      command: process.execPath,
      args: [path.join(root, 'server', 'mcp-entry.mjs')],
    },
  },
});

await write('deepskills/skills/deepskills/SKILL.md', skillDoc);

await write('.claude-plugin/marketplace.json', {
  name: 'deepskills-local',
  owner: { name: 'DeepSkills' },
  plugins: [{ name: 'deepskills', source: './deepskills', description: manifest.description }],
});

await write('.agents/plugins/marketplace.json', {
  name: 'deepskills-local',
  interface: { displayName: 'DeepSkills Local' },
  plugins: [{
    name: 'deepskills',
    source: { source: 'local', path: './deepskills' },
    policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
    category: 'Productivity',
  }],
});

console.log('Local plugin marketplace:', out);
