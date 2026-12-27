import fs from 'node:fs/promises';
import path from 'node:path';

const repos = String(process.env.DEEPSKILLS_DISCOVERY_REPOS || '').split(',').map(v => v.trim()).filter(Boolean);
const limit = Math.max(1, Math.min(100, Number(process.env.DEEPSKILLS_DISCOVERY_LIMIT) || 100));
const out = path.resolve('catalog/discovered-sources.json');

const popularCandidates = [
  'anthropics/skills', 'anthropics/claude-cookbooks', 'anthropics/knowledge-work-plugins',
  'openai/skills', 'vercel-labs/agent-skills', 'vercel-labs/skills',
  'github/awesome-copilot', 'microsoft/skills', 'huggingface/skills',
  'obra/superpowers', 'expo/skills', 'google-gemini/gemini-cli',
  'langchain-ai/langchain', 'assafelovic/gpt-researcher', 'massive/gpt-researcher',
  'ethereum-lists/chains', 'modelcontextprotocol/servers', 'upstash/agent-skills',
];

const candidates = [...new Set([...popularCandidates, ...repos])].slice(0, limit);
const headers = {
  'User-Agent': 'DeepSkills-Catalog',
  Accept: 'application/vnd.github+json',
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
};

const discovered = [];
for (const repo of candidates) {
  try {
    const response = await fetch(`https://api.github.com/repos/${repo}`, { headers, signal: AbortSignal.timeout(30000) });
    if (!response.ok) continue;
    const metadata = await response.json();
    if (metadata.archived || metadata.disabled) continue;
    discovered.push({
      repo,
      name: metadata.name,
      fullName: metadata.full_name,
      description: metadata.description || '',
      homepage: metadata.homepage || '',
      license: metadata.license?.spdx_id || null,
      stars: metadata.stargazers_count || 0,
      pushedAt: metadata.pushed_at || null,
      defaultBranch: metadata.default_branch || 'main',
    });
  } catch {}
}

await fs.writeFile(out, JSON.stringify({ limit, discovered }, null, 2) + '\n');
console.log(JSON.stringify({ repositories: candidates.length, verified: discovered.length, output: out }, null, 2));
