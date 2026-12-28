import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const temp = await mkdtemp(path.join(os.tmpdir(), 'deepskills-test-'));
process.env.DEEPSKILLS_DATA = temp;
process.env.DEEPSKILLS_NO_SEED = '1';

const catalog = await import('../server/catalog.mjs');
const quality = await import('../server/quality.mjs');

const richBody = `---
name: sample-design
description: Design clear, distinctive web interfaces with accessible typography, layout hierarchy, and intentional visual craft. Use when creating or auditing UI components.
---

# Sample Design Workflow

Use this skill whenever designing web interfaces, component libraries, or visual design systems.

## Design Direction & Aesthetics

1. Audit visual hierarchy, contrast, and spacing tokens before writing CSS.
2. Establish a focused color palette and intentional typographic scale.
3. Align spacing rhythm across cards, toolbars, sidebars, and drawers.
4. Build accessible interactive components with visible focus rings and keyboard navigation.

## Implementation Checklist

- Always define semantic CSS custom properties for surfaces, borders, text, and accents.
- Never rely on generic default templates without clear aesthetic direction.
- Avoid low-contrast muted text on dark panels; verify WCAG AA ratios.
- Keep animations crisp, purposeful, and respectful of reduced-motion preferences.

## Tokens Example

\`\`\`css
:root {
  --accent: #8e78ff;
  --surface: #151619;
  --border: #2a2b30;
}
\`\`\`

## Verification Steps

\`\`\`bash
npm run build
npm test
\`\`\`
`;

test('metadata and categorization handle folded descriptions', () => {
  const m = catalog.metadata('---\nname: frontend-design\ndescription: >\n  Design clear interfaces.\n  Use typography.\n---\nBody');
  assert.equal(m.name, 'frontend-design');
  assert.equal(m.description, 'Design clear interfaces. Use typography.');
  assert.equal(catalog.categorize(m.name, m.description), 'Design');
  assert.equal(catalog.metadata('No frontmatter'), null);
});

test('quality evaluator rejects low-quality stubs, translations, and spam repos while scoring rich skills high', () => {
  const good = quality.evaluateSkill({
    name: 'sample-design',
    description: 'Design clear, distinctive web interfaces with accessible typography and layout hierarchy. Use when creating UI components.',
    repo: 'anthropics/skills',
    file: 'skills/sample-design/SKILL.md',
    installs: 250000,
  }, richBody);
  assert.equal(good.accepted, true);
  assert.ok(good.score >= 89, 'expected Tier S score, got ' + good.score);
  assert.equal(good.tier, 'S');
  assert.equal(good.verified, 1);

  const retired = quality.evaluateSkill({ name: 'old-skill', description: 'Retired skill, replaced by new-skill. Use for old workflows.', repo: 'langchain-ai/langchain-skills', file: 'skills/old/SKILL.md' }, richBody);
  assert.equal(retired.accepted, false);
  assert.equal(retired.reason, 'deprecated-stub');

  const thin = quality.evaluateSkill({ name: 'tiny-skill', description: 'A tiny stub skill for testing.', repo: 'someone/repo', file: 'skills/tiny/SKILL.md' }, '---\nname: tiny-skill\ndescription: stub\n---\nToo short.');
  assert.equal(thin.accepted, false);
  assert.equal(thin.reason, 'thin-body');

  const localized = quality.evaluateSkill({ name: 'sample-design', description: '日本語翻訳：このファイルは翻訳が必要です', repo: 'affaan-m/ecc', file: 'translations/ja/skills/sample-design/SKILL.md' }, richBody);
  assert.equal(localized.accepted, false);

  const spam = quality.evaluateSkill({ name: 'ai-video', description: 'Generate AI videos with full workflows and steps.', repo: 'bankai-skills/superpowers', file: 'skills/ai-video/SKILL.md' }, richBody);
  assert.equal(spam.accepted, false);
  assert.equal(spam.reason, 'blocked-repo');

  const chinaRepo = quality.evaluateSkill({ name: 'lark-event', description: 'Lark/Feishu real-time event listening workflow.', repo: 'larksuite/cli', file: 'skills/lark-event/SKILL.md' }, richBody);
  assert.equal(chinaRepo.accepted, false);

  const chinaSkill = quality.evaluateSkill({ name: 'xiaohongshu-search', description: 'Search Xiaohongshu RedNote posts and notes.', repo: 'browser-act/skills', file: 'skills/xiaohongshu-search/SKILL.md' }, richBody);
  assert.equal(chinaSkill.accepted, false);
  assert.equal(chinaSkill.reason, 'policy-filtered');
});

test('deduplicator removes exact duplicates, slug duplicates, and near-clones keeping highest authority winner', () => {
  const official = {
    id: 'a1', name: 'pdf', canonical_slug: 'pdf', repo: 'anthropics/skills', file: 'skills/pdf/SKILL.md',
    quality_score: 94, verified: 1, installs: 500000, word_count: 400,
    content_hash: quality.contentHash(richBody), _simhash: quality.simHash64(richBody),
  };
  const dupeSlug = {
    id: 'a2', name: 'pdf', canonical_slug: 'pdf', repo: 'random/repo', file: 'skills/pdf/SKILL.md',
    quality_score: 72, verified: 0, installs: 1000, word_count: 350,
    content_hash: 'different-hash', _simhash: 123456n,
  };
  const nearClone = {
    id: 'a3', name: 'pdf-rebranded', canonical_slug: 'pdf-rebranded', repo: 'clone/repo', file: 'skills/pdf-rebranded/SKILL.md',
    quality_score: 68, verified: 0, installs: 500, word_count: 400,
    content_hash: 'other-hash', _simhash: quality.simHash64(richBody + '\nMinor tweak.'),
  };
  const { kept, stats } = quality.deduplicateSkills([dupeSlug, nearClone, official]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].id, 'a1');
  assert.equal(stats.slugDupes + stats.nearDupes + stats.exactContentDupes, 2);
});

test('search, recommend, and AI fast-read (index, batch, pack) work end-to-end', async () => {
  const evaluated = quality.evaluateSkill({
    name: 'sample-design',
    description: 'Visual layout and distinctive web interface design workflow. Use when building UI.',
    repo: 'anthropics/skills',
    file: 'skills/sample-design/SKILL.md',
    installs: 120000,
  }, richBody);

  catalog.upsertSkillRow({
    id: 'test1',
    name: 'sample-design',
    canonical_slug: evaluated.slug,
    description: 'Visual layout and distinctive web interface design workflow. Use when building UI.',
    category: 'Design',
    source: 'anthropic',
    provider: 'Claude',
    repo: 'anthropics/skills',
    file: 'skills/sample-design/SKILL.md',
    revision: 'abc',
    updated: new Date().toISOString(),
    quality_score: evaluated.score,
    quality_tier: evaluated.tier,
    installs: 120000,
    verified: 1,
    trending: 1,
    word_count: evaluated.wordCount,
    token_estimate: evaluated.tokenEstimate,
    content_hash: evaluated.contentHash,
    digest: evaluated.digest,
    triggers: evaluated.triggers.join(','),
    content: richBody,
    distilled: evaluated.distilled,
  });

  assert.equal(catalog.search({ q: 'sample des' }).total, 1);
  assert.equal(catalog.search({ category: 'Documents' }).total, 0);
  assert.equal(catalog.search({ provider: 'Claude' }).total, 1);
  assert.equal(catalog.search({ tier: 'S' }).total, 1);
  assert.equal(catalog.search({ q: '" OR *' }).total, 0);
  assert.equal(catalog.search({ limit: 1, offset: 1 }).items.length, 0);

  assert.equal(catalog.recommend('help create visual design')[0].id, 'test1');
  assert.deepEqual(catalog.recommend('the and a'), []);

  // AI fast-read index
  const idx = catalog.aiIndex({ format: 'compact' });
  assert.equal(idx.catalogTotal, 1);
  assert.match(idx.text, /sample-design/);

  // Batch read by name without network/disk
  const batch = await catalog.aiBatch({ names: ['sample-design'], mode: 'distilled' });
  assert.equal(batch.count, 1);
  assert.match(batch.bundle, /Sample Design Workflow/);
  assert.ok(!batch.bundle.includes('---\nname: sample-design'), 'distilled should strip frontmatter');

  // One-shot task pack
  const pack = await catalog.aiPack({ task: 'design a modern visual web interface', topK: 3 });
  assert.equal(pack.loadedCount, 1);
  assert.match(pack.pack, /Sample Design Workflow/);
});

test('install copies a pinned local snapshot or cached SQLite content and preserves existing files', async () => {
  const folder = path.join(temp, 'sources', 'anthropic', 'skills', 'sample-design');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'SKILL.md'), 'sample instructions');
  catalog.db.prepare('INSERT OR REPLACE INTO source_state VALUES (?,?,?,?,NULL)').run('anthropic', 'abc', 'today', 1);
  const skill = catalog.getSkill('test1');
  const workspace = path.join(temp, 'workspace');
  const target = await catalog.installSkill(skill, workspace);
  assert.equal(await readFile(path.join(target, 'SKILL.md'), 'utf8'), 'sample instructions');
  await assert.rejects(catalog.installSkill(skill, workspace), /already installed/);

  const batchResult = await catalog.installSkillsBatch(['test1'], workspace);
  assert.equal(batchResult.skipped.length, 1);
});

test('plugin manifests are indexed with source metadata', async () => {
  const { indexPlugins, listPlugins } = await import('../server/plugins.mjs');
  const root = path.join(temp, 'plugin-source');
  await mkdir(path.join(root, 'demo', '.claude-plugin'), { recursive: true });
  await writeFile(path.join(root, 'demo', '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'demo', description: 'Design tools', version: '1.0' }));
  assert.equal(await indexPlugins(catalog.db, root, { id: 'test', repo: 'example/repo' }, 'abc'), 1);
  assert.equal(listPlugins(catalog.db, 'demo')[0].revision, 'abc');
});

test.after(async () => { catalog.db.close(); await rm(temp, { recursive: true, force: true }); });
