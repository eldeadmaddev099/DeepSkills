import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import {
  db,
  dataDir,
  metadata,
  categorize,
  upsertSkillRow,
  setCurationMeta,
  aiIndex,
} from '../server/catalog.mjs';
import { sources, resolveProvider } from '../server/sources.mjs';
import { extractArchive } from '../server/archive.mjs';
import { indexPlugins } from '../server/plugins.mjs';
import {
  canonicalSlug,
  evaluateSkill,
  deduplicateSkills,
  isBlockedRepo,
  isOfficialRepo,
  isRenownedRepo,
} from '../server/quality.mjs';
import { invalidateAiCache } from '../server/ai-engine.mjs';

const CONCURRENCY = Math.max(2, Math.min(12, Number(process.env.CURATE_CONCURRENCY) || 8));
const MAX_TRENDING_REPOS = Math.max(20, Math.min(300, Number(process.env.CURATE_TRENDING_REPOS) || 160));
const REFRESH_SKILLS_SH = process.env.CURATE_REFRESH_DISCOVERY !== '0';

// Large monorepos where fetching only SKILL.md via GitHub tree API avoids downloading 100MB+ source tarballs.
const MONOREPO_TREE_REPOS = new Set([
  'vercel/next.js',
  'vercel/ai',
  'vercel/turborepo',
  'shadcn-ui/ui',
  'browser-use/browser-use',
  'anthropics/claude-code',
  'microsoft/playwright-cli',
  'googleworkspace/cli',
  'larksuite/cli',
  'sentry/dev',
]);

const LIVE_QUERIES = [
  'claude', 'anthropic', 'openai', 'google', 'gemini', 'firebase', 'flutter',
  'vercel', 'nextjs', 'microsoft', 'azure', 'playwright', 'cloudflare', 'aws',
  'supabase', 'stripe', 'prisma', 'neon', 'convex', 'clerk', 'better-auth',
  'shadcn', 'expo', 'remotion', 'sentry', 'cursor', 'obsidian', 'firecrawl',
  'gsap', 'langchain', 'upstash', 'redis', 'mongodb', 'clickhouse', 'elastic',
  'grafana', 'hashicorp', 'shopify', 'sanity', 'resend', 'netlify', 'elevenlabs',
  'nvidia', 'unity', 'angular', 'vue', 'svelte', 'astro', 'tailwind', 'rust',
  'golang', 'swift', 'python', 'typescript', 'react', 'security', 'testing',
  'frontend', 'design', 'browser', 'mcp', 'agent', 'seo', 'marketing', '3d', 'video',
];

const ghHeaders = {
  'User-Agent': 'DeepSkills-Curator',
  Accept: 'application/vnd.github+json',
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
};

async function runPool(items, worker, concurrency = CONCURRENCY) {
  let cursor = 0;
  const results = new Array(items.length);
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => next()));
  return results;
}

async function loadAndRefreshDiscovery() {
  const cacheFile = path.resolve(dataDir, 'skills-sh-discovered.json');
  const found = new Map();
  try {
    const cached = JSON.parse(await fs.readFile(cacheFile, 'utf8'));
    for (const item of cached.skills || []) {
      if (item?.source && item?.skillId && item?.name) {
        const key = `${item.source}/${item.skillId}`;
        const prev = found.get(key);
        if (!prev || (item.installs || 0) > (prev.installs || 0)) found.set(key, item);
      }
    }
  } catch {}

  const before = found.size;
  if (REFRESH_SKILLS_SH) {
    console.log(`Refreshing live trending data from skills.sh (${LIVE_QUERIES.length} provider & topic queries)...`);
    await runPool(LIVE_QUERIES, async (q) => {
      try {
        const url = `https://www.skills.sh/api/search?q=${encodeURIComponent(q)}&limit=50`;
        const res = await fetch(url, { headers: { 'User-Agent': 'DeepSkills-Curator' }, signal: AbortSignal.timeout(15000) });
        if (!res.ok) return;
        const data = await res.json();
        for (const item of data.skills || []) {
          if (!item?.source || !item?.skillId || !item?.name) continue;
          const key = `${item.source}/${item.skillId}`;
          const prev = found.get(key);
          if (!prev || (item.installs || 0) >= (prev.installs || 0)) found.set(key, item);
        }
      } catch {}
    }, 6);
    await fs.writeFile(cacheFile, JSON.stringify({ skills: [...found.values()] }, null, 2) + '\n');
  }
  console.log(`Discovery cache ready: ${found.size} skills (${found.size - before >= 0 ? '+' : ''}${found.size - before} net new).`);
  return [...found.values()];
}

async function walkSkills(root, dir = root, out = []) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory() && !['.git', 'node_modules', '.venv', 'dist', 'vendor', 'build', '.next'].includes(e.name)) {
      await walkSkills(root, path.join(dir, e.name), out);
    } else if (e.isFile() && e.name === 'SKILL.md') {
      out.push(path.relative(root, path.join(dir, e.name)).split(path.sep).join('/'));
    }
  }
  return out;
}

async function fetchRepoViaTree(repo) {
  let branch = 'main';
  let treeData = null;
  for (const candidate of ['main', 'master', 'canary']) {
    const res = await fetch(`https://api.github.com/repos/${repo}/git/trees/${candidate}?recursive=1`, {
      headers: ghHeaders,
      signal: AbortSignal.timeout(25000),
    });
    if (res.ok) {
      treeData = await res.json();
      branch = candidate;
      break;
    }
  }
  if (!treeData?.tree) return null;

  const skillPaths = treeData.tree
    .filter(n => n.type === 'blob' && /(?:^|\/)SKILL\.md$/.test(n.path))
    .map(n => n.path)
    .slice(0, 120);

  const files = [];
  await runPool(skillPaths, async (file) => {
    try {
      const rawUrl = `https://raw.githubusercontent.com/${repo}/${branch}/${file.split('/').map(encodeURIComponent).join('/')}`;
      const r = await fetch(rawUrl, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) return;
      files.push({ file, content: await r.text() });
    } catch {}
  }, 6);

  return { revision: treeData.sha || branch, files, plugins: [] };
}

async function fetchRepoViaArchive(repo, keepSnapshotForSource = null) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'deepskills-curate-'));
  try {
    let archive = null;
    let branch = 'main';
    for (const candidate of ['main', 'master', 'canary']) {
      const res = await fetch(`https://codeload.github.com/${repo}/tar.gz/${candidate}`, {
        signal: AbortSignal.timeout(65000),
      });
      if (res.ok) {
        archive = res;
        branch = candidate;
        break;
      }
    }
    if (!archive?.ok) return null;

    const buf = Buffer.from(await archive.arrayBuffer());
    if (buf.length > 90 * 1024 * 1024) {
      return null;
    }

    const extracted = path.join(tmp, 'extracted');
    await fs.mkdir(extracted, { recursive: true });
    await extractArchive(buf, extracted);
    const top = (await fs.readdir(extracted, { withFileTypes: true })).find(e => e.isDirectory());
    if (!top) return null;
    const root = path.join(extracted, top.name);

    const skillFiles = await walkSkills(root);
    const files = [];
    for (const file of skillFiles) {
      try {
        const content = await fs.readFile(path.join(root, file), 'utf8');
        files.push({ file, content });
      } catch {}
    }

    // Index plugin.json manifests while extracted
    if (keepSnapshotForSource) {
      try {
        await indexPlugins(db, root, keepSnapshotForSource, branch);
      } catch {}
    }

    return { revision: branch, files };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const started = Date.now();
  const discovered = await loadAndRefreshDiscovery();

  // Build install lookup + repo stats from skills.sh
  const installLookup = new Map();
  const repoStats = new Map();
  for (const item of discovered) {
    const repo = String(item.source || '').trim();
    const repoKey = repo.toLowerCase();
    const installs = Number(item.installs || 0);
    const keys = [
      `${repoKey}/${String(item.skillId || '').toLowerCase()}`,
      `${repoKey}/${canonicalSlug(item.name)}`,
    ];
    for (const k of keys) {
      if (installs > (installLookup.get(k) || 0)) installLookup.set(k, installs);
    }
    if (!isBlockedRepo(repo)) {
      const r = repoStats.get(repoKey) || { repo, count: 0, maxInstalls: 0, totalInstalls: 0 };
      r.count++;
      r.maxInstalls = Math.max(r.maxInstalls, installs);
      r.totalInstalls += installs;
      repoStats.set(repoKey, r);
    }
  }

  // Build deduplicated target repo list: Official sources first, then top trending community repos.
  const queue = [];
  const queuedRepos = new Set();

  for (const src of sources) {
    const key = src.repo.toLowerCase();
    if (queuedRepos.has(key)) continue;
    queuedRepos.add(key);
    queue.push({
      sourceId: src.id,
      repo: src.repo,
      provider: src.provider,
      officialSource: src,
      priority: 'official',
    });
  }

  // Add top trending community / extra provider repos sorted by totalInstalls + maxInstalls.
  const rankedTrending = [...repoStats.values()]
    .filter(r => !queuedRepos.has(r.repo.toLowerCase()))
    .filter(r => r.totalInstalls >= 15000 || r.maxInstalls >= 8000 || isOfficialRepo(r.repo) || isRenownedRepo(r.repo))
    .sort((a, b) => (
      (isOfficialRepo(b.repo) ? 1 : 0) - (isOfficialRepo(a.repo) ? 1 : 0)
      || (isRenownedRepo(b.repo) ? 1 : 0) - (isRenownedRepo(a.repo) ? 1 : 0)
      || b.totalInstalls - a.totalInstalls
      || b.maxInstalls - a.maxInstalls
    ))
    .slice(0, MAX_TRENDING_REPOS);

  for (const r of rankedTrending) {
    queuedRepos.add(r.repo.toLowerCase());
    queue.push({
      sourceId: r.repo,
      repo: r.repo,
      provider: resolveProvider(r.repo, r.repo),
      officialSource: null,
      priority: 'trending',
    });
  }

  console.log(`Curating ${queue.length} repositories (${sources.length} official/featured + ${rankedTrending.length} top trending)...`);

  const allCandidates = [];
  const rejectionReasons = {};
  const sourceResults = new Map();
  let scannedFiles = 0;
  let repoSuccess = 0;
  let repoFailed = 0;
  let completed = 0;

  await runPool(queue, async (entry) => {
    const repoLower = entry.repo.toLowerCase();
    let fetched = null;
    try {
      if (MONOREPO_TREE_REPOS.has(repoLower)) {
        fetched = await fetchRepoViaTree(entry.repo);
      }
      if (!fetched) {
        fetched = await fetchRepoViaArchive(entry.repo, entry.officialSource);
      }
    } catch {
      fetched = null;
    }

    completed++;
    if (!fetched || !fetched.files.length) {
      repoFailed++;
      if (completed % 25 === 0 || completed === queue.length) {
        console.log(`  [${completed}/${queue.length}] scanned=${scannedFiles} accepted=${allCandidates.length} ok=${repoSuccess} skip=${repoFailed}`);
      }
      return;
    }

    repoSuccess++;
    let acceptedFromRepo = 0;
    const now = new Date().toISOString();

    for (const { file, content } of fetched.files) {
      scannedFiles++;
      const m = metadata(content);
      if (!m) {
        rejectionReasons['missing-frontmatter'] = (rejectionReasons['missing-frontmatter'] || 0) + 1;
        continue;
      }
      const slug = canonicalSlug(m.name);
      const parent = path.posix.basename(path.posix.dirname(file)).toLowerCase();
      const installs = Math.max(
        installLookup.get(`${repoLower}/${slug}`) || 0,
        installLookup.get(`${repoLower}/${parent}`) || 0
      );

      const evaluation = evaluateSkill(
        { name: m.name, description: m.description, repo: entry.repo, file, installs },
        content
      );
      if (!evaluation.accepted) {
        rejectionReasons[evaluation.reason] = (rejectionReasons[evaluation.reason] || 0) + 1;
        continue;
      }

      const id = createHash('sha256').update(entry.repo + ':' + file).digest('hex').slice(0, 20);
      allCandidates.push({
        id,
        name: m.name,
        canonical_slug: evaluation.slug,
        description: m.description.slice(0, 4000),
        category: categorize(m.name, m.description, file),
        source: entry.sourceId,
        provider: entry.provider || resolveProvider(entry.sourceId, entry.repo),
        repo: entry.repo,
        file,
        revision: fetched.revision,
        updated: now,
        quality_score: evaluation.score,
        quality_tier: evaluation.tier,
        installs,
        verified: evaluation.verified,
        trending: evaluation.trending,
        word_count: evaluation.wordCount,
        token_estimate: evaluation.tokenEstimate,
        content_hash: evaluation.contentHash,
        digest: evaluation.digest,
        triggers: evaluation.triggers.join(','),
        content,
        distilled: evaluation.distilled,
        _simhash: evaluation.simhash,
      });
      acceptedFromRepo++;
    }

    sourceResults.set(entry.sourceId, { revision: fetched.revision, synced: now, count: acceptedFromRepo });
    if (completed % 25 === 0 || completed === queue.length) {
      console.log(`  [${completed}/${queue.length}] scanned=${scannedFiles} accepted=${allCandidates.length} ok=${repoSuccess} skip=${repoFailed}`);
    }
  }, CONCURRENCY);

  // Also check any previously cached local snapshots in .deepskills/sources if their live fetch failed.
  const localSourcesRoot = path.join(dataDir, 'sources');
  for (const src of sources) {
    if (sourceResults.has(src.id)) continue;
    const localDir = path.join(localSourcesRoot, src.id);
    try {
      await fs.access(localDir);
      const files = await walkSkills(localDir);
      const state = db.prepare('SELECT revision FROM source_state WHERE id=?').get(src.id);
      const rev = state?.revision || 'main';
      const now = new Date().toISOString();
      let count = 0;
      for (const file of files) {
        scannedFiles++;
        const content = await fs.readFile(path.join(localDir, file), 'utf8');
        const m = metadata(content);
        if (!m) continue;
        const slug = canonicalSlug(m.name);
        const parent = path.posix.basename(path.posix.dirname(file)).toLowerCase();
        const repoLower = src.repo.toLowerCase();
        const installs = Math.max(
          installLookup.get(`${repoLower}/${slug}`) || 0,
          installLookup.get(`${repoLower}/${parent}`) || 0
        );
        const evaluation = evaluateSkill({ name: m.name, description: m.description, repo: src.repo, file, installs }, content);
        if (!evaluation.accepted) {
          rejectionReasons[evaluation.reason] = (rejectionReasons[evaluation.reason] || 0) + 1;
          continue;
        }
        const id = createHash('sha256').update(src.repo + ':' + file).digest('hex').slice(0, 20);
        allCandidates.push({
          id,
          name: m.name,
          canonical_slug: evaluation.slug,
          description: m.description.slice(0, 4000),
          category: categorize(m.name, m.description, file),
          source: src.id,
          provider: src.provider,
          repo: src.repo,
          file,
          revision: rev,
          updated: now,
          quality_score: evaluation.score,
          quality_tier: evaluation.tier,
          installs,
          verified: evaluation.verified,
          trending: evaluation.trending,
          word_count: evaluation.wordCount,
          token_estimate: evaluation.tokenEstimate,
          content_hash: evaluation.contentHash,
          digest: evaluation.digest,
          triggers: evaluation.triggers.join(','),
          content,
          distilled: evaluation.distilled,
          _simhash: evaluation.simhash,
        });
        count++;
      }
      if (count > 0) sourceResults.set(src.id, { revision: rev, synced: now, count });
    } catch {}
  }

  console.log(`\nRunning global deduplication across ${allCandidates.length} quality-verified candidates...`);
  const { kept, stats: dedupStats } = deduplicateSkills(allCandidates);

  const lowQualityRemoved = Object.values(rejectionReasons).reduce((a, b) => a + b, 0);
  const duplicatesRemoved = dedupStats.exactContentDupes + dedupStats.slugDupes + dedupStats.nearDupes;

  // Count final kept per source
  const finalSourceCounts = new Map();
  for (const row of kept) {
    finalSourceCounts.set(row.source, (finalSourceCounts.get(row.source) || 0) + 1);
  }

  const curationMeta = {
    lastCurated: new Date().toISOString(),
    reposQueried: queue.length,
    reposIndexed: repoSuccess,
    totalScanned: scannedFiles,
    keptCount: kept.length,
    lowQualityRemoved,
    duplicatesRemoved,
    duplicateBreakdown: {
      exactContent: dedupStats.exactContentDupes,
      canonicalSlug: dedupStats.slugDupes,
      nearClone: dedupStats.nearDupes,
    },
    rejectionReasons,
    providersCovered: new Set(kept.map(r => r.provider)).size,
    elapsedSeconds: Number(((Date.now() - started) / 1000).toFixed(1)),
  };

  console.log('Writing curated catalog into SQLite...');
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM skill_contents');
    db.exec('DELETE FROM skill_search');
    db.exec('DELETE FROM skills');
    for (const row of kept) upsertSkillRow(row);

    const stateStmt = db.prepare('INSERT OR REPLACE INTO source_state VALUES (?,?,?,?,NULL)');
    for (const [sourceId, info] of sourceResults) {
      stateStmt.run(sourceId, info.revision, info.synced, finalSourceCounts.get(sourceId) || 0);
    }
    setCurationMeta(curationMeta);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  db.exec('PRAGMA optimize');
  invalidateAiCache();

  // Prebuild static fast AI files on disk for zero-latency reading
  const compact = aiIndex({ format: 'compact' });
  const llms = aiIndex({ format: 'llms' });
  await fs.writeFile(path.join(dataDir, 'ai-index.txt'), compact.text + '\n', 'utf8');
  await fs.writeFile(path.join(dataDir, 'llms.txt'), llms.text + '\n', 'utf8');
  await fs.writeFile(path.join(dataDir, 'curation-report.json'), JSON.stringify(curationMeta, null, 2) + '\n', 'utf8');

  const tierCounts = kept.reduce((m, r) => { m[r.quality_tier] = (m[r.quality_tier] || 0) + 1; return m; }, {});
  const topProviders = [...kept.reduce((m, r) => m.set(r.provider, (m.get(r.provider) || 0) + 1), new Map()).entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20);

  console.log('\n=== CURATION COMPLETE ===');
  console.log(JSON.stringify({
    ...curationMeta,
    tiers: tierCounts,
    compactIndexTokens: compact.estimatedTokens,
    compactIndexMs: compact.elapsedMs,
    topProviders,
  }, null, 2));
}

await main();
