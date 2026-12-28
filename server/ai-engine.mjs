import { performance } from 'node:perf_hooks';
import { canonicalSlug, distillContent, estimateTokens, qualityTier } from './quality.mjs';

let cachedVersion = -1;
let cachedRows = [];
let cachedById = new Map();
let cachedBySlug = new Map();
let cachedFormatted = new Map();
let cachedDocFreq = new Map();

const BRAND_SET = new Set([
  'nextjs', 'clerk', 'sanity', 'shopify', 'wordpress', 'salesforce', 'azure', 'aws', 'firebase',
  'convex', 'prisma', 'neon', 'cloudflare', 'stripe', 'supabase', 'expo', 'flutter',
  'angular', 'vue', 'vuejs', 'svelte', 'unity', 'blender', 'obsidian', 'grafana',
  'elastic', 'mongodb', 'redis', 'clickhouse', 'sentry', 'resend', 'apify', 'firecrawl',
  'elevenlabs', 'nvidia', 'solana', 'dotnet', 'swift', 'ios', 'android', 'rust', 'golang',
  'remotion', 'gsap', 'shadcn', 'upstash', 'netlify', 'hashicorp', 'slack', 'cursor',
  'playwright', 'langchain', 'huggingface', 'figma', 'dbt', 'docker', 'kubernetes',
  'pulumi', 'livekit', 'inngest', 'trigger', 'temporal', 'n8n', 'appwrite', 'payload',
  'planetscale', 'railway', 'browserbase', 'mastra', 'genkit', 'amplitude', 'pixijs',
]);

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'create', 'make', 'help',
  'build', 'using', 'have', 'want', 'skill', 'skills', 'task', 'a', 'an', 'to', 'of',
  'in', 'my', 'i', 'need', 'how', 'can', 'best', 'good', 'app', 'application', 'project',
  'web', 'website', 'saas', 'tool', 'tools', 'use', 'your', 'our', 'new', 'full', 'complete',
]);

const GENERIC_LOW_WEIGHT = new Set([
  'test', 'tests', 'testing', 'e2e', 'code', 'api', 'data', 'design', 'ui', 'ux', 'dev', 'development',
  'deploy', 'deployment', 'setup', 'config', 'guide', 'workflow', 'pattern', 'patterns',
  'billing', 'payment', 'payments', 'auth', 'database', 'backend', 'frontend', 'server',
]);

function formatInstalls(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (v >= 1_000) return (v / 1_000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(v);
}

function normalizeTaskText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\bnext\.?js\b/g, 'nextjs')
    .replace(/\bnode\.?js\b/g, 'nodejs')
    .replace(/\bvue\.?js\b/g, 'vuejs')
    .replace(/\bthree\.?js\b/g, 'threejs')
    .replace(/\bshadcn\/ui\b/g, 'shadcn')
    .replace(/\bui\/ux\b/g, 'ui ux')
    .replace(/\bci\/cd\b/g, 'cicd')
    .replace(/\bpostgres(?:ql)?\b/g, 'postgres');
}

function extractTokens(str) {
  return String(str || '').toLowerCase().match(/[a-z0-9]+/g) || [];
}

export function invalidateAiCache() {
  cachedVersion = -1;
  cachedRows = [];
  cachedById = new Map();
  cachedBySlug = new Map();
  cachedFormatted = new Map();
  cachedDocFreq = new Map();
}

export function getAllSkillsFast(db) {
  const version = db.prepare('PRAGMA data_version').get().data_version;
  if (version === cachedVersion && cachedRows.length) return cachedRows;

  const rawRows = db.prepare(`
    SELECT id, name, canonical_slug, description, digest, triggers, category,
           source, provider, repo, file, revision, updated,
           quality_score, quality_tier, installs, verified, trending,
           word_count, token_estimate, has_content
    FROM skills
    ORDER BY quality_score DESC, installs DESC, verified DESC, name COLLATE NOCASE ASC
  `).all();

  cachedById = new Map();
  cachedBySlug = new Map();
  cachedDocFreq = new Map();

  for (const row of rawRows) {
    const slug = row.canonical_slug || canonicalSlug(row.name);
    const slugTokens = new Set(extractTokens(slug));
    if (slugTokens.has('next') && (row.provider === 'Vercel' || /next/i.test(row.repo))) slugTokens.add('nextjs');
    const provTokens = new Set(extractTokens(row.provider || row.source));
    const triggerTokens = new Set(extractTokens(row.triggers || ''));
    const descTokens = new Set(extractTokens((row.description || '').slice(0, 600)));
    const repoTokens = new Set(extractTokens(row.repo || ''));

    // Identify specific vendor/brand ownership for unmentioned-brand precision filtering.
    const ownBrands = new Set();
    for (const t of [...provTokens, ...slugTokens, ...repoTokens]) {
      if (BRAND_SET.has(t)) ownBrands.add(t);
    }

    const allDocTokens = new Set([...slugTokens, ...provTokens, ...triggerTokens, ...descTokens]);
    for (const tok of allDocTokens) {
      if (tok.length > 1) cachedDocFreq.set(tok, (cachedDocFreq.get(tok) || 0) + 1);
    }

    Object.defineProperty(row, '_idx', {
      value: { slug, slugTokens, provTokens, triggerTokens, descTokens, repoTokens, ownBrands },
      enumerable: false,
      configurable: true,
    });

    cachedById.set(row.id, row);
    if (!cachedBySlug.has(slug)) cachedBySlug.set(slug, row);
    cachedBySlug.set(row.name.toLowerCase(), row);
  }

  cachedRows = rawRows;
  cachedFormatted = new Map();
  cachedVersion = version;
  return cachedRows;
}

export function lookupSkillFast(db, idOrName) {
  getAllSkillsFast(db);
  const key = String(idOrName || '').trim();
  if (!key) return null;
  return cachedById.get(key)
    || cachedBySlug.get(key.toLowerCase())
    || cachedBySlug.get(canonicalSlug(key))
    || null;
}

export function recommendFast(db, task, limit = 8) {
  const all = getAllSkillsFast(db);
  if (!all.length) return [];

  const norm = normalizeTaskText(task);
  const rawTokens = [...new Set(extractTokens(norm))].filter(w => w.length > 1 && !STOP_WORDS.has(w)).slice(0, 16);
  if (!rawTokens.length) return [];

  const N = all.length;
  const querySet = new Set(rawTokens);

  // IDF weighting so specific technologies (supabase, stripe, playwright, nextjs) beat generic words (test, app).
  const tokenWeights = new Map();
  for (const tok of rawTokens) {
    const df = cachedDocFreq.get(tok) || 1;
    let idf = Math.log((N + 1) / (df + 1)) + 1;
    if (BRAND_SET.has(tok)) idf *= 1.65;
    else if (GENERIC_LOW_WEIGHT.has(tok)) idf *= 0.45;
    tokenWeights.set(tok, idf);
  }

  // Also detect compound brand aliases from raw tokens
  const mentionedBrands = new Set();
  for (const tok of rawTokens) {
    if (BRAND_SET.has(tok)) mentionedBrands.add(tok);
    if (tok === 'nextjs' || tok === 'next') mentionedBrands.add('vercel');
    if (tok === 'react') mentionedBrands.add('vercel');
    if (tok === 'e2e') mentionedBrands.add('playwright');
  }

  const scored = [];
  for (let i = 0; i < all.length; i++) {
    const s = all[i];
    const idx = s._idx;
    let matchScore = 0;
    const matchedTokens = [];

    for (const tok of rawTokens) {
      const w = tokenWeights.get(tok);
      let tokScore = 0;
      if (idx.slug === tok) tokScore = 24 * w;
      else if (idx.slugTokens.has(tok)) tokScore = 11 * w;
      else if (idx.provTokens.has(tok)) tokScore = 13 * w;
      else if (idx.repoTokens.has(tok) && tok.length >= 4) tokScore = 7 * w;
      else if (idx.triggerTokens.has(tok)) tokScore = 4.5 * w;
      else if (idx.descTokens.has(tok)) tokScore = 2.2 * w;
      else if (tok.length >= 4 && idx.slug.includes(tok)) tokScore = 6 * w;

      if (tokScore > 0) {
        matchScore += tokScore;
        matchedTokens.push(tok);
      }
    }
    if (matchScore <= 0) continue;

    // Penalize skills tied to an unmentioned third-party vendor (prevents e.g. clerk-testing, sanity, or prisma hijacking unrelated prompts).
    let vendorFactor = 1;
    if (idx.ownBrands.size > 0) {
      let hasMentionedBrand = false;
      for (const b of idx.ownBrands) {
        if (mentionedBrands.has(b) || querySet.has(b)) { hasMentionedBrand = true; break; }
      }
      if (!hasMentionedBrand) vendorFactor = 0.42;
      else {
        const provBrand = [...idx.provTokens].find(t => BRAND_SET.has(t));
        if (provBrand && !mentionedBrands.has(provBrand) && !querySet.has(provBrand)) {
          vendorFactor = 0.65;
        }
      }
    }

    const qualityBonus = ((s.quality_score || 60) / 100) * 10
      + (s.verified ? 3.5 : 0)
      + Math.min(5, Math.log10((s.installs || 0) + 1) * 0.75);

    const baseScore = matchScore * vendorFactor + qualityBonus;
    scored.push({ skill: s, baseScore, matchedTokens });
  }

  if (!scored.length) return [];
  scored.sort((a, b) => b.baseScore - a.baseScore);

  // Greedy multi-topic diversity selection over top 120 candidates so multi-stack prompts cover EVERY mentioned technology.
  const pool = scored.slice(0, 120);
  const maxOut = Math.max(1, Math.min(40, Number(limit) || 8));
  const picked = [];
  const usedIds = new Set();
  const coveredTokens = new Set();
  const providerPicks = new Map();

  // Only prioritize high-signal tokens for diversity coverage
  const keyTokens = new Set(rawTokens.filter(t => !GENERIC_LOW_WEIGHT.has(t)));

  while (picked.length < maxOut && picked.length < pool.length) {
    let bestIdx = -1;
    let bestVal = -Infinity;

    const hasUncoveredKey = [...keyTokens].some(t => !coveredTokens.has(t));

    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      if (usedIds.has(cand.skill.id)) continue;

      let val = cand.baseScore;
      if (hasUncoveredKey) {
        let newCoverageBonus = 0;
        let onlyAlreadyCovered = true;
        for (const tok of cand.matchedTokens) {
          if (keyTokens.has(tok) && !coveredTokens.has(tok)) {
            newCoverageBonus += (tokenWeights.get(tok) || 1) * 14;
            onlyAlreadyCovered = false;
          }
        }
        val += newCoverageBonus;
        if (onlyAlreadyCovered && picked.length < keyTokens.size) {
          val *= 0.55;
        }
      }

      const prevProvCount = providerPicks.get(cand.skill.provider) || 0;
      if (prevProvCount > 0 && hasUncoveredKey) {
        val *= Math.pow(0.75, prevProvCount);
      }

      if (val > bestVal) {
        bestVal = val;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) break;
    const chosen = pool[bestIdx];
    usedIds.add(chosen.skill.id);
    for (const tok of chosen.matchedTokens) coveredTokens.add(tok);
    providerPicks.set(chosen.skill.provider, (providerPicks.get(chosen.skill.provider) || 0) + 1);
    picked.push({ ...chosen.skill, score: Number(chosen.baseScore.toFixed(2)) });
  }

  return picked;
}

function compactLine(s) {
  const tier = s.quality_tier || qualityTier(s.quality_score || 0);
  const score = s.quality_score || 0;
  const prov = s.provider || s.source;
  const inst = s.installs ? formatInstalls(s.installs) : '-';
  const summary = (s.digest || s.description || '').replace(/[\r\n|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
  return `${s.id} | ${s.name} | ${s.category} | ${prov} | ${tier}:${score} | ${inst} | ${summary}`;
}

function microLine(s) {
  const tier = s.quality_tier || qualityTier(s.quality_score || 0);
  const score = s.quality_score || 0;
  const prov = s.provider || s.source;
  const inst = s.installs >= 1000 ? '/' + formatInstalls(s.installs) : '';
  const brief = (s.description || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 68);
  return `${s.name}[${prov}/${tier}${score}${inst}]: ${brief}`;
}

export function buildAllSkillsIndex(db, options = {}) {
  const started = performance.now();
  const all = getAllSkillsFast(db);
  const {
    format = 'micro',
    category = '',
    provider = '',
    source = '',
    tier = '',
    minQuality = 0,
    trendingOnly = false,
    verifiedOnly = false,
    offset = 0,
    limit = 0,
  } = options;

  const isUnfilteredAll = !category && !provider && !source && !tier && !minQuality && !trendingOnly && !verifiedOnly && !offset && !limit;
  if (isUnfilteredAll && cachedFormatted.has(format)) {
    return { ...cachedFormatted.get(format), elapsedMs: Number((performance.now() - started).toFixed(2)) };
  }

  let list = all;
  if (category) {
    const c = category.toLowerCase();
    list = list.filter(s => s.category.toLowerCase() === c);
  }
  if (provider) {
    const p = provider.toLowerCase();
    list = list.filter(s => (s.provider || '').toLowerCase() === p || s.source.toLowerCase() === p);
  }
  if (source) {
    const src = source.toLowerCase();
    list = list.filter(s => s.source.toLowerCase() === src);
  }
  if (tier) {
    const t = tier.toUpperCase();
    list = list.filter(s => (s.quality_tier || qualityTier(s.quality_score || 0)) === t);
  }
  if (minQuality > 0) {
    list = list.filter(s => (s.quality_score || 0) >= minQuality);
  }
  if (trendingOnly) {
    list = list.filter(s => s.trending || (s.installs || 0) >= 5000);
  }
  if (verifiedOnly) {
    list = list.filter(s => s.verified);
  }

  const totalMatching = list.length;
  const start = Math.max(0, Number(offset) || 0);
  const lim = Number(limit) > 0 ? Math.min(10000, Number(limit)) : totalMatching;
  const slice = list.slice(start, start + lim);
  const cachedLocally = all.reduce((n, s) => n + (s.has_content ? 1 : 0), 0);
  const providerCount = new Set(all.map(s => s.provider).filter(Boolean)).size;

  let text = '';
  let items = undefined;

  if (format === 'json') {
    items = slice.map(s => ({
      id: s.id,
      name: s.name,
      category: s.category,
      provider: s.provider || s.source,
      repo: s.repo,
      tier: s.quality_tier || qualityTier(s.quality_score || 0),
      quality: s.quality_score || 0,
      installs: s.installs || 0,
      verified: !!s.verified,
      tokens: s.token_estimate || 0,
      triggers: s.triggers ? s.triggers.split(',').filter(Boolean) : [],
      digest: s.digest || s.description.slice(0, 160),
    }));
  } else if (format === 'catalog-map') {
    const byCat = new Map();
    const byProv = new Map();
    for (const s of slice) {
      if (!byCat.has(s.category)) byCat.set(s.category, []);
      byCat.get(s.category).push(s);
      byProv.set(s.provider || s.source, (byProv.get(s.provider || s.source) || 0) + 1);
    }
    const provLine = [...byProv.entries()].sort((a, b) => b[1] - a[1]).map(([p, c]) => `${p}(${c})`).join(', ');
    const parts = [
      `# DeepSkills Catalog Map (${slice.length} curated high-quality skills · ${providerCount} providers · 0 duplicates · ${cachedLocally}/${all.length} offline)`,
      `Providers: ${provLine}`,
      `Tip: Call read_all_skills_index(format="micro") to scan every skill at once, read_all_skills_index(tier="S") for elite skills, or pack_skills_for_task(task="...") for instant distilled instructions.`,
      '',
    ];
    for (const [cat, rows] of [...byCat.entries()].sort((a, b) => b[1].length - a[1].length)) {
      const top = rows.slice(0, 8).map(s => `${s.name}(${s.provider}/${s.quality_tier}${s.quality_score})`).join(', ');
      parts.push(`## ${cat} (${rows.length})`);
      parts.push(`Top: ${top}`);
    }
    text = parts.join('\n');
  } else if (format === 'micro') {
    const byCat = new Map();
    for (const s of slice) {
      if (!byCat.has(s.category)) byCat.set(s.category, []);
      byCat.get(s.category).push(s);
    }
    const parts = [
      `# DeepSkills Micro Index (${slice.length}/${all.length} skills · ${providerCount} providers · 0 duplicates · ${cachedLocally}/${all.length} offline)`,
      `# Pass any skill names directly to read_skills_batch(names=[...]) or use pack_skills_for_task(task="...").`,
    ];
    for (const [cat, rows] of [...byCat.entries()].sort((a, b) => b[1].length - a[1].length)) {
      parts.push(`\n## ${cat} (${rows.length})`);
      for (const s of rows) parts.push(microLine(s));
    }
    text = parts.join('\n');
  } else if (format === 'grouped') {
    const byCat = new Map();
    for (const s of slice) {
      if (!byCat.has(s.category)) byCat.set(s.category, []);
      byCat.get(s.category).push(s);
    }
    const parts = [
      `# DeepSkills Curated Index (${slice.length}/${all.length} high-quality skills · 0 duplicates · ${cachedLocally}/${all.length} offline cached)`,
      `# Columns: id | name | provider | tier:score | installs | summary`,
    ];
    for (const [cat, rows] of byCat) {
      parts.push(`\n## ${cat} (${rows.length})`);
      for (const s of rows) {
        const tierCode = s.quality_tier || qualityTier(s.quality_score || 0);
        const inst = s.installs ? formatInstalls(s.installs) : '-';
        const summary = (s.digest || s.description || '').replace(/[\r\n|]+/g, ' ').trim().slice(0, 140);
        parts.push(`${s.id} | ${s.name} | ${s.provider || s.source} | ${tierCode}:${s.quality_score || 0} | ${inst} | ${summary}`);
      }
    }
    text = parts.join('\n');
  } else if (format === 'llms') {
    const byCat = new Map();
    for (const s of slice) {
      if (!byCat.has(s.category)) byCat.set(s.category, []);
      byCat.get(s.category).push(s);
    }
    const parts = [
      '# DeepSkills — High-Quality AI Agent Skill Index',
      '',
      `> ${all.length} curated, deduplicated, quality-scored AI agent skills across ${providerCount} official providers and trending frameworks. Use \`read_skills_batch\` or \`pack_skills_for_task\` (MCP) or \`POST /api/ai/batch\` to load full instructions fast.`,
      '',
    ];
    for (const [cat, rows] of byCat) {
      parts.push(`## ${cat}`);
      for (const s of rows) {
        const inst = s.installs ? `, ${formatInstalls(s.installs)} installs` : '';
        parts.push(`- **${s.name}** (\`${s.id}\`, ${s.provider || s.source}, Tier ${s.quality_tier || 'A'} ${s.quality_score || 0}/100${inst}): ${(s.digest || s.description).replace(/\s+/g, ' ').slice(0, 150)}`);
      }
      parts.push('');
    }
    text = parts.join('\n');
  } else {
    const header = [
      `# DeepSkills Fast Index (${slice.length}/${all.length} high-quality skills · ${providerCount} providers · 0 duplicates · ${cachedLocally}/${all.length} cached offline)`,
      `# Format: id | name | category | provider | tier:score | installs | digest`,
      `# Tip: Pass any IDs or names to read_skills_batch or use pack_skills_for_task for instant multi-skill instructions.`,
    ];
    text = header.concat(slice.map(compactLine)).join('\n');
  }

  const estimatedTokens = format === 'json'
    ? estimateTokens(JSON.stringify(items))
    : estimateTokens(text);

  const payload = {
    catalogTotal: all.length,
    totalMatching,
    returned: slice.length,
    offset: start,
    cachedLocally,
    format,
    estimatedTokens,
    elapsedMs: Number((performance.now() - started).toFixed(2)),
    ...(format === 'json' ? { items } : { text }),
  };

  if (isUnfilteredAll && format !== 'json') {
    cachedFormatted.set(format, payload);
  }
  return payload;
}

export async function readSkillsBatch(db, skillContentFn, options = {}) {
  const started = performance.now();
  const {
    ids = [],
    names = [],
    category = '',
    provider = '',
    mode = 'distilled',
    maxTokens = 32000,
    limit = 25,
  } = options;

  const maxItems = mode === 'digest' ? Math.min(250, Math.max(1, Number(limit) || 100)) : Math.min(50, Math.max(1, Number(limit) || 25));
  const resolved = [];
  const seen = new Set();

  const explicitRefs = [...(Array.isArray(ids) ? ids : []), ...(Array.isArray(names) ? names : [])];
  if (explicitRefs.length) {
    for (const ref of explicitRefs) {
      const hit = lookupSkillFast(db, ref);
      if (hit && !seen.has(hit.id)) {
        seen.add(hit.id);
        resolved.push(hit);
        if (resolved.length >= maxItems) break;
      }
    }
  } else {
    let pool = getAllSkillsFast(db);
    if (category) pool = pool.filter(s => s.category.toLowerCase() === category.toLowerCase());
    if (provider) pool = pool.filter(s => (s.provider || '').toLowerCase() === provider.toLowerCase() || s.source.toLowerCase() === provider.toLowerCase());
    resolved.push(...pool.slice(0, maxItems));
  }

  if (!resolved.length) {
    return { count: 0, mode, estimatedTokens: 0, elapsedMs: Number((performance.now() - started).toFixed(2)), skills: [], bundle: '' };
  }

  const totalBudgetChars = Math.max(2000, Math.min(500000, (Number(maxTokens) || 32000) * 4));
  const perSkillBudget = Math.max(500, Math.floor(totalBudgetChars / resolved.length));

  const placeholders = resolved.map(() => '?').join(',');
  const contentRows = new Map(
    db.prepare(`SELECT id, content, distilled FROM skill_contents WHERE id IN (${placeholders})`)
      .all(...resolved.map(s => s.id))
      .map(r => [r.id, r])
  );

  // Fetch any missing contents concurrently (crucial for cloud/seed-only mode so 4 skills fetch in parallel instead of serially).
  const missingContents = new Map();
  if (mode !== 'digest' && skillContentFn) {
    const toFetch = resolved.filter(m => !contentRows.get(m.id)?.content && !contentRows.get(m.id)?.distilled);
    if (toFetch.length) {
      await Promise.all(toFetch.map(async (meta) => {
        try { missingContents.set(meta.id, await skillContentFn(meta)); } catch {}
      }));
    }
  }

  const skills = [];
  const bundleParts = [];

  for (const meta of resolved) {
    const stored = contentRows.get(meta.id);
    const fetched = missingContents.get(meta.id);
    let body = '';
    if (mode === 'digest') {
      body = meta.digest || meta.description;
    } else if (mode === 'full') {
      const full = stored?.content || fetched || meta.description;
      body = full.length > perSkillBudget && explicitRefs.length > 1
        ? full.slice(0, perSkillBudget) + '\n…[truncated to fit batch token budget]'
        : full;
    } else {
      let dist = stored?.distilled || '';
      if (!dist && (stored?.content || fetched)) dist = distillContent(stored?.content || fetched);
      if (!dist) dist = meta.description;
      body = dist.length > perSkillBudget ? distillContent(dist, perSkillBudget) : dist;
    }

    const entry = {
      id: meta.id,
      name: meta.name,
      category: meta.category,
      provider: meta.provider || meta.source,
      repo: meta.repo,
      qualityScore: meta.quality_score || 0,
      qualityTier: meta.quality_tier || qualityTier(meta.quality_score || 0),
      installs: meta.installs || 0,
      verified: !!meta.verified,
      triggers: meta.triggers ? meta.triggers.split(',').filter(Boolean) : [],
      content: body,
      estimatedTokens: estimateTokens(body),
    };
    skills.push(entry);
    bundleParts.push(
      `=== SKILL: ${entry.name} (${entry.provider} · ${entry.category} · Tier ${entry.qualityTier} ${entry.qualityScore}/100 · id:${entry.id}) ===\n${body}`
    );
  }

  const bundle = bundleParts.join('\n\n');
  return {
    count: skills.length,
    mode,
    estimatedTokens: estimateTokens(bundle),
    elapsedMs: Number((performance.now() - started).toFixed(2)),
    skills,
    bundle,
  };
}

export async function packSkillsForTask(db, recommendFn, skillContentFn, options = {}) {
  const started = performance.now();
  const {
    task = '',
    topK = 5,
    indexCount = 15,
    mode = 'distilled',
    maxTokens = 14000,
  } = options;

  const k = Math.min(20, Math.max(1, Number(topK) || 5));
  const extra = Math.min(100, Math.max(0, Number(indexCount) || 15));
  const ranked = recommendFn(task, k + extra);
  const primary = ranked.slice(0, k);
  const related = ranked.slice(k, k + extra);

  const batch = primary.length
    ? await readSkillsBatch(db, skillContentFn, {
        ids: primary.map(s => s.id),
        mode,
        maxTokens: Math.max(2000, (Number(maxTokens) || 14000) - extra * 45),
        limit: k,
      })
    : { count: 0, skills: [], bundle: '', estimatedTokens: 0 };

  const relatedIndex = related.map(compactLine).join('\n');
  const fullPack = [
    `# DeepSkills Task Pack`,
    `Task: ${String(task).trim()}`,
    `Loaded: ${batch.count} full/distilled high-quality skills + ${related.length} related index entries`,
    '',
    batch.bundle || '(No direct skill matches found for this task.)',
    ...(related.length ? ['', '=== RELATED SKILLS (call read_skills_batch with IDs or names if needed) ===', relatedIndex] : []),
  ].join('\n');

  return {
    task: String(task || ''),
    catalogTotal: getAllSkillsFast(db).length,
    loadedCount: batch.count,
    relatedCount: related.length,
    mode,
    estimatedTokens: estimateTokens(fullPack),
    elapsedMs: Number((performance.now() - started).toFixed(2)),
    skills: batch.skills.map(({ content, ...rest }) => rest),
    related: related.map(s => ({ id: s.id, name: s.name, category: s.category, provider: s.provider || s.source, qualityScore: s.quality_score || 0 })),
    pack: fullPack,
  };
}

export function getTrendingSkills(db, { category = '', provider = '', limit = 30 } = {}) {
  let list = getAllSkillsFast(db);
  if (category) list = list.filter(s => s.category.toLowerCase() === category.toLowerCase());
  if (provider) list = list.filter(s => (s.provider || '').toLowerCase() === provider.toLowerCase() || s.source.toLowerCase() === provider.toLowerCase());
  const sorted = [...list].sort((a, b) => (
    (b.installs || 0) - (a.installs || 0)
    || (b.quality_score || 0) - (a.quality_score || 0)
    || a.name.localeCompare(b.name)
  ));
  return sorted.slice(0, Math.min(200, Math.max(1, Number(limit) || 30)));
}
