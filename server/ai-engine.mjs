import { performance } from 'node:perf_hooks';
import { canonicalSlug, distillContent, estimateTokens, qualityTier } from './quality.mjs';

let cachedVersion = -1;
let cachedRows = [];
let cachedById = new Map();
let cachedBySlug = new Map();
let cachedFormatted = new Map();

function formatInstalls(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (v >= 1_000) return (v / 1_000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(v);
}

export function invalidateAiCache() {
  cachedVersion = -1;
  cachedRows = [];
  cachedById = new Map();
  cachedBySlug = new Map();
  cachedFormatted = new Map();
}

export function getAllSkillsFast(db) {
  const version = db.prepare('PRAGMA data_version').get().data_version;
  if (version === cachedVersion && cachedRows.length) return cachedRows;

  cachedRows = db.prepare(`
    SELECT id, name, canonical_slug, description, digest, triggers, category,
           source, provider, repo, file, revision, updated,
           quality_score, quality_tier, installs, verified, trending,
           word_count, token_estimate, has_content
    FROM skills
    ORDER BY quality_score DESC, installs DESC, verified DESC, name COLLATE NOCASE ASC
  `).all();

  cachedById = new Map();
  cachedBySlug = new Map();
  for (const row of cachedRows) {
    cachedById.set(row.id, row);
    const slug = row.canonical_slug || canonicalSlug(row.name);
    if (!cachedBySlug.has(slug)) cachedBySlug.set(slug, row);
    cachedBySlug.set(row.name.toLowerCase(), row);
  }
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
      `> ${all.length} curated, deduplicated, quality-scored AI agent skills across ${providerCount} official providers and trending frameworks. Use \`read_skills_batch\` or \`pack_skills_for_task\` (MCP) or \`POST /api/ai/batch\` to load full instructions in <5ms.`,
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

  // Fetch cached content/distilled in ONE single primary-key lookup from skill_contents.
  const placeholders = resolved.map(() => '?').join(',');
  const contentRows = new Map(
    db.prepare(`SELECT id, content, distilled FROM skill_contents WHERE id IN (${placeholders})`)
      .all(...resolved.map(s => s.id))
      .map(r => [r.id, r])
  );

  const skills = [];
  const bundleParts = [];

  for (const meta of resolved) {
    const stored = contentRows.get(meta.id);
    let body = '';
    if (mode === 'digest') {
      body = meta.digest || meta.description;
    } else if (mode === 'full') {
      let full = stored?.content || '';
      if (!full && skillContentFn) {
        try { full = await skillContentFn(meta); } catch { full = meta.description; }
      }
      body = full.length > perSkillBudget && explicitRefs.length > 1
        ? full.slice(0, perSkillBudget) + '\n…[truncated to fit batch token budget]'
        : full;
    } else {
      let dist = stored?.distilled || '';
      if (!dist && stored?.content) dist = distillContent(stored.content);
      if (!dist && skillContentFn) {
        try { dist = distillContent(await skillContentFn(meta)); } catch { dist = meta.description; }
      }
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
