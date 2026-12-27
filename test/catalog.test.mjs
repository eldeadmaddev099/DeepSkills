import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const temp = await mkdtemp(path.join(os.tmpdir(), 'deepskills-test-'));
process.env.DEEPSKILLS_DATA = temp;
process.env.DEEPSKILLS_NO_SEED = '1';
const catalog = await import('../server/catalog.mjs');
test('metadata and categorization handle folded descriptions', () => {
  const m = catalog.metadata('---\nname: frontend-design\ndescription: >\n  Design clear interfaces.\n  Use typography.\n---\nBody');
  assert.equal(m.name, 'frontend-design');
  assert.equal(m.description, 'Design clear interfaces. Use typography.');
  assert.equal(catalog.categorize(m.name, m.description), 'Design');
  assert.equal(catalog.metadata('No frontmatter'), null);
});
test('search supports prefixes, filtering and pagination', () => {
  catalog.db.prepare('INSERT INTO skills VALUES (?,?,?,?,?,?,?,?,?)').run('test1','sample-design','Visual layout','Design','test','example/repo','skills/sample-design/SKILL.md','abc','today');
  catalog.db.prepare('INSERT INTO skill_search VALUES (?,?,?,?,?)').run('test1','sample-design','Visual layout','Design','example/repo');
  assert.equal(catalog.search({ q: 'sample des' }).total, 1);
  assert.equal(catalog.search({ category: 'Documents' }).total, 0);
  assert.equal(catalog.search({ q: '" OR *' }).total, 0);
  assert.equal(catalog.search({ limit: 1, offset: 1 }).items.length, 0);
});
test('install copies a pinned local snapshot and preserves existing files', async () => {
  const folder = path.join(temp, 'sources', 'test', 'skills', 'sample-design');
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'SKILL.md'), 'sample instructions');
  catalog.db.prepare('INSERT INTO source_state VALUES (?,?,?,?,NULL)').run('test','abc','today',1);
  const skill = catalog.getSkill('test1'), workspace = path.join(temp, 'workspace');
  const target = await catalog.installSkill(skill, workspace);
  assert.equal(await readFile(path.join(target, 'SKILL.md'), 'utf8'), 'sample instructions');
  await assert.rejects(catalog.installSkill(skill, workspace), /already installed/);
});
test('natural language recommendations rank matching skills', () => {
  assert.equal(catalog.recommend('help create visual design')[0].id, 'test1');
  assert.deepEqual(catalog.recommend('the and a'), []);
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
