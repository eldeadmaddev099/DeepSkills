import { createHash } from 'node:crypto';

export const OFFICIAL_ORGS = new Set([
  'anthropics', 'openai', 'vercel', 'vercel-labs', 'github', 'microsoft', 'huggingface',
  'google', 'google-gemini', 'google-labs-code', 'googleworkspace', 'googlechrome',
  'firebase', 'flutter', 'dart-lang', 'dotnet', 'cloudflare', 'aws', 'awslabs',
  'cursor', 'supabase', 'stripe', 'prisma', 'neondatabase', 'convex', 'clerk',
  'better-auth', 'expo', 'shadcn-ui', 'shadcn', 'remotion-dev', 'getsentry', 'sentry',
  'firecrawl', 'obsidianmd', 'greensock', 'langchain-ai', 'upstash', 'elastic',
  'hashicorp', 'mongodb', 'redis', 'clickhouse', 'grafana', 'shopify', 'sanity-io',
  'resend', 'netlify', 'elevenlabs', 'nvidia', 'unity-technologies', 'angular',
  'vuejs-ai', 'trailofbits', 'slackapi', 'wordpress', 'apify', 'browser-use',
  'modelcontextprotocol', 'solana-foundation', 'solana-mobile', 'mastra-ai',
  'genkit-ai', 'amplitude', 'pixijs', 'assistant-ui', 'mcp-use', 'warpdotdev',
  'forcedotcom', 'software-mansion', 'callstack', 'callstackincubator',
  'momentic-ai', 'humanlayer', 'heygen-com', 'higgsfield-ai', 'celigo',
  'datadog', 'posthog', 'dbt-labs', 'duckdb', 'temporalio', 'inngest', 'triggerdotdev',
  'livekit', 'replicate', 'fal-ai', 'exa-labs', 'browserbase', 'n8n-io', 'payloadcms',
  'appwrite', 'sveltejs', 'nuxt', 'withastro', 'tailwindlabs', 'vitejs', 'oven-sh',
  'denoland', 'pytorch', 'ollama', 'docker', 'kubernetes', 'pulumi', 'terraform',
  'figma', 'makenotion', 'linear', 'railwayapp', 'planetscale', 'tursodatabase',
]);

export const RENOWNED_REPOS = new Set([
  'obra/superpowers',
  'mattpocock/skills',
  'addyosmani/agent-skills',
  'addyosmani/web-quality-skills',
  'emilkowalski/skills',
  'antfu/skills',
  'pbakaus/impeccable',
  'coreyhaines31/marketingskills',
  'wshobson/agents',
  'mcollina/skills',
  'twostraws/swiftui-agent-skill',
  'ibelick/ui-skills',
  'samber/cc-skills-golang',
  'samber/developer-platform-skills',
  'samber/developer-relations-skills',
  'bmad-code-org/bmad-method',
  'currents-dev/playwright-best-practices-skill',
  'onmax/nuxt-skills',
  'cloudai-x/threejs-skills',
  'nextlevelbuilder/ui-ux-pro-max-skill',
  'leonxlnx/taste-skill',
  'gamedev-skills/awesome-gamedev-agent-skills',
  'dpearson2699/swift-ios-skills',
  'margelo/react-native-skills',
  'jeffallan/claude-skills',
  'alirezarezvani/claude-skills',
  'claude-office-skills/skills',
  'juliusbrussee/caveman',
  'riekelt/principal-engineer',
  'riekelt/technical-writer',
  'riekelt/multi-agent-review',
  'multica-ai/andrej-karpathy-skills',
  'intellectronica/agent-skills',
  'arvindrk/extract-design-system',
  'spillwavesolutions/design-doc-mermaid',
  'othmanadi/planning-with-files',
  'squirrelscan/skills',
  'jakubkrehel/skills',
  'nutlope/hallmark',
  'cathrynlavery/diagram-design',
  'iannuttall/seo',
  'iannuttall/seo-skills',
  'agricidaniel/claude-seo',
  'aaron-he-zhu/seo-geo-claude-skills',
  'miqdadbadjuber/anti-slop',
  'browser-act/skills',
  'majidmanzarpour/threejs-game-skills',
  'shubhamsaboo/awesome-llm-apps',
  'iart-ai/web-animation-skills',
]);

const BLOCKED_REPO_PATTERNS = [
  /^(bankai-skills|101-skills|skills-101|beltsh|magentosh|qu-skills|skills-shell|its-a-skill-issue|spirit-sh|doany-ai|gencraft-labs|genmedia-labs|prime-skills|buruviqis88|sickn33|smartworldarafath|forgwe958|cachekernel2)\//i,
  /^(larksuite|feishu|huaweicloud|huawei|alibaba|aliyun|alibabacloud|tencent|tencentcloud|baidu|bytedance|volcengine|deepseek-ai|qwenlm|zhipuai|moonshotai|minimax-ai|modelscope|actionbook|jimliu|alchaincyf|yuan1z0825|dontbesilent2025|tw93|jackwener|yaklang|nexscope-ai|dify|langgenius|lobehub)\//i,
  /(?:china|chinese|feishu|larksuite|huaweicloud|alibaba|aliyun|tencent|baidu|bytedance|xiaohongshu|taobao|douyin|wechat|weixin|dingtalk|zhihu|bilibili|weibo|deepseek|qwen|baoyu|huashu)/i,
  /^[^/]+\/\.(dotfiles|claude|config|cursor|codex)$/i,
];

const HAN_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
const CHINA_META_RE = /\b(china|chinese|prc|beijing|shanghai|shenzhen|guangzhou|hangzhou|hong\s*kong|mandarin|cantonese|pinyin|hanzi|zh[-_]?cn|zh[-_]?hans|zh[-_]?hant|feishu|lark(?:suite|[-_](?:sheets|drive|base|wiki|slides|mail|event|skill|workflow|markdown|im|doc|bot|calendar|task|vc|contact|shared))?|dingtalk|dingding|wechat|weixin|wecom|wxwork|douyin|tiktok|xiaohongshu|rednote|xhs|little\s*red\s*book|goofish|xianyu|1688|aliexpress|taobao|tmall|alipay|antgroup|alibaba|aliyun|alicloud|alibabacloud|tencent|qcloud|baidu|huawei|huaweicloud|bytedance|volcengine|volcano\s*engine|doubao|coze|bilibili|weibo|zhihu|pinduoduo|meituan|kuaishou|dianping|ctrip|netease|xiaomi|qwen[0-9a-z-]*|tongyi|deepseek[0-9a-z-]*|dsv3|moonshot|kimi|zhipu|chatglm|glm-?[0-9]|minimax|baichuan|stepfun|sensetime|iflytek|modelscope|gitee|renminbi|cny|rmb|a-share|baoyu|huashu|dify|ragflow|maxkb|fastgpt|lobechat|jlcpcb)\b/i;

const LOCALIZED_PATH_RE = /(?:^|\/)(?:translations?|i18n|l10n|locales?|zh(?:-cn|-tw|-hans|-hant)?|ja|jp|ko|kr|es|fr|de|pt(?:-br)?|ru|vi|th|id|tr|ar|pl|nl|it)\//i;
const TEST_FIXTURE_PATH_RE = /(?:^|\/)(?:__tests__|fixtures?|mocks?|test-fixtures?|examples?\/hello|templates?\/(?:basic|sample|example|starter))\//i;
const PLACEHOLDER_RE = /(?:翻訳が必要|需要翻译|번역이 필요|translation needed|needs translation|\btodo:\s|\btbd\b|coming soon|work in progress|lorem ipsum|replace this with|insert description here)/i;
const JUNK_SLUG_RE = /^(?:test|sample|example|demo|hello-world|my-skill|template|placeholder|foo|bar|baz|untitled|new-skill|dummy)(?:-skill)?$/i;
const LINK_STUB_RE = /(?:moved to|deprecated|retired skill|replaced by|compatibility entry for the former|see readme|redirected to|this skill has been replaced)/i;
const NON_LATIN_HEAVY_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff]/g;

export function canonicalSlug(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isOfficialRepo(repo) {
  const org = String(repo || '').split('/')[0].toLowerCase();
  return OFFICIAL_ORGS.has(org);
}

export function isRenownedRepo(repo) {
  return RENOWNED_REPOS.has(String(repo || '').toLowerCase());
}

export function isBlockedRepo(repo) {
  const r = String(repo || '').trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(r)) return true;
  if (/\/superpowers$/i.test(r) && r.toLowerCase() !== 'obra/superpowers') return true;
  return BLOCKED_REPO_PATTERNS.some(re => re.test(r));
}

export function stripFrontmatter(content) {
  return String(content || '').replace(/^\uFEFF?---\s*\r?\n[\s\S]*?\r?\n---(?:\s*\r?\n|$)/, '').trim();
}

export function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text || '').length / 4));
}

export function contentHash(content) {
  const body = stripFrontmatter(content)
    .toLowerCase()
    .replace(/`{3}[\s\S]*?`{3}/g, m => m.replace(/\s+/g, ' '))
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return createHash('sha256').update(body).digest('hex').slice(0, 24);
}

function fnv1a64(str) {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let i = 0; i < str.length; i++) {
    hash ^= BigInt(str.charCodeAt(i));
    hash = (hash * prime) & 0xffffffffffffffffn;
  }
  return hash;
}

export function simHash64(content) {
  const words = stripFrontmatter(content)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w.length > 1);
  if (words.length < 4) return 0n;
  const v = new Int32Array(64);
  const limit = Math.min(words.length - 2, 1200);
  for (let i = 0; i < limit; i++) {
    const h = fnv1a64(words[i] + ' ' + words[i + 1] + ' ' + words[i + 2]);
    for (let b = 0; b < 64; b++) {
      if ((h >> BigInt(b)) & 1n) v[b]++;
      else v[b]--;
    }
  }
  let out = 0n;
  for (let b = 0; b < 64; b++) {
    if (v[b] > 0) out |= (1n << BigInt(b));
  }
  return out;
}

export function hammingDistance64(a, b) {
  let x = a ^ b;
  let dist = 0;
  while (x) {
    x &= x - 1n;
    dist++;
  }
  return dist;
}

export function extractHeadings(content, max = 6) {
  const body = stripFrontmatter(content);
  const headings = [];
  for (const line of body.split(/\r?\n/)) {
    const m = line.match(/^#{1,3}\s+(.+)$/);
    if (!m) continue;
    const clean = m[1].replace(/[*_`#[\]]/g, '').trim();
    if (clean.length >= 2 && clean.length <= 80 && !headings.includes(clean)) {
      headings.push(clean);
      if (headings.length >= max) break;
    }
  }
  return headings;
}

export function extractTriggers(name, description, content) {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'when', 'use', 'using',
    'your', 'you', 'are', 'can', 'will', 'how', 'all', 'any', 'not', 'but', 'our', 'has',
    'have', 'also', 'more', 'most', 'skill', 'skills', 'agent', 'agents', 'guide', 'help',
    'helps', 'tool', 'tools', 'file', 'files', 'based', 'best', 'work', 'make', 'about',
  ]);
  const text = `${name.replace(/[-_]/g, ' ')} ${description} ${extractHeadings(content, 5).join(' ')}`;
  const freq = new Map();
  for (const token of text.toLowerCase().match(/[a-z][a-z0-9.+#/-]{1,24}/g) || []) {
    const clean = token.replace(/^[./-]+|[./-]+$/g, '');
    if (clean.length < 2 || stop.has(clean)) continue;
    freq.set(clean, (freq.get(clean) || 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([t]) => t);
}

export function distillContent(content, maxChars = 0) {
  let text = stripFrontmatter(content)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/^\s*[-*_]{3,}\s*$/gm, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (maxChars > 0 && text.length > maxChars) {
    const slice = text.slice(0, maxChars);
    const cut = Math.max(slice.lastIndexOf('\n## '), slice.lastIndexOf('\n\n'));
    text = (cut > maxChars * 0.55 ? slice.slice(0, cut) : slice).trim() + '\n…[truncated; fetch full skill if needed]';
  }
  return text;
}

export function buildDigest(name, description, content) {
  const cleanDesc = String(description || '').replace(/\s+/g, ' ').trim();
  const firstSentence = cleanDesc.length <= 170
    ? cleanDesc
    : (cleanDesc.slice(0, 170).replace(/[,;:\s]+\S*$/, '') + '…');
  const headings = extractHeadings(content, 4)
    .filter(h => canonicalSlug(h) !== canonicalSlug(name))
    .slice(0, 3);
  return headings.length ? `${firstSentence} [${headings.join(' · ')}]` : firstSentence;
}

export function qualityTier(score) {
  if (score >= 89) return 'S';
  if (score >= 80) return 'A';
  return 'B';
}

export function isChinaRelated({ name = '', description = '', repo = '', file = '', triggers = '', digest = '' } = {}, content = '') {
  if (repo && /(?:larksuite|feishu|huaweicloud|alibaba|aliyun|tencent|baidu|bytedance|deepseek|qwen|zhipu|moonshot|minimax|modelscope|actionbook|baoyu|huashu|china|chinese|open\.feishu)/i.test(repo)) {
    return true;
  }
  const headings = content ? extractHeadings(content, 12).join(' ') : '';
  const metaText = `${name} ${description} ${file} ${triggers} ${digest} ${headings}`;
  if (CHINA_META_RE.test(metaText)) return true;
  if ((metaText.match(HAN_CHAR_RE) || []).length > 0) return true;
  const body = stripFrontmatter(content);
  if ((body.match(HAN_CHAR_RE) || []).length >= 10) return true;
  return false;
}

export function evaluateSkill({ name, description, repo = '', file = '', installs = 0 }, content) {
  const slug = canonicalSlug(name);
  const desc = String(description || '').replace(/\s+/g, ' ').trim();
  const raw = String(content || '');
  const body = stripFrontmatter(raw);
  const official = isOfficialRepo(repo);
  const renowned = isRenownedRepo(repo);

  if (repo && isBlockedRepo(repo)) return { accepted: false, reason: 'blocked-repo', score: 0 };
  if (isChinaRelated({ name, description: desc, repo, file }, raw)) return { accepted: false, reason: 'policy-filtered', score: 0 };
  if (slug.length < 2 || slug.length > 90) return { accepted: false, reason: 'invalid-slug', score: 0 };
  if (JUNK_SLUG_RE.test(slug)) return { accepted: false, reason: 'placeholder-slug', score: 0 };
  if (file && LOCALIZED_PATH_RE.test(file)) return { accepted: false, reason: 'localized-duplicate', score: 0 };
  if (file && TEST_FIXTURE_PATH_RE.test(file)) return { accepted: false, reason: 'test-fixture', score: 0 };
  if (desc.length < 25 || canonicalSlug(desc) === slug) return { accepted: false, reason: 'weak-description', score: 0 };
  if (PLACEHOLDER_RE.test(desc) || PLACEHOLDER_RE.test(body.slice(0, 400))) {
    return { accepted: false, reason: 'placeholder-content', score: 0 };
  }

  // Filter non-English translation duplicates cleanly.
  const nonLatinDesc = (desc.match(NON_LATIN_HEAVY_RE) || []).length;
  if (desc.length > 0 && nonLatinDesc / desc.length > 0.3) {
    return { accepted: false, reason: 'non-english-duplicate', score: 0 };
  }
  const sampleBody = body.slice(0, 1500);
  const nonLatinBody = (sampleBody.match(NON_LATIN_HEAVY_RE) || []).length;
  if (sampleBody.length > 0 && nonLatinBody / sampleBody.length > 0.35) {
    return { accepted: false, reason: 'non-english-body', score: 0 };
  }

  const words = body.match(/[A-Za-z0-9_+#.-]+/g) || [];
  const wordCount = words.length;
  if (body.length < 180 || wordCount < 28) {
    return { accepted: false, reason: 'thin-body', score: 0 };
  }
  if (LINK_STUB_RE.test(desc) || (body.length < 500 && LINK_STUB_RE.test(body))) {
    return { accepted: false, reason: 'deprecated-stub', score: 0 };
  }

  // Compute 0-100 quality score
  let score = 0;

  // 1. Provider authority (0-28)
  if (official) score += 28;
  else if (renowned) score += 20;
  else if (installs >= 10000) score += 15;
  else if (installs >= 1000) score += 11;
  else score += 6;

  // 2. Community adoption / trending (0-22)
  if (installs > 0) {
    score += Math.min(22, Math.round(Math.log10(installs + 1) * 3.65));
  } else if (official) {
    score += 10;
  } else if (renowned) {
    score += 8;
  }

  // 3. Content depth & structure (0-30)
  if (body.length >= 1200 && body.length <= 55000) score += 10;
  else if (body.length > 55000) score += 8;
  else if (body.length >= 600) score += 7;
  else if (body.length >= 300) score += 4;
  else score += 2;

  const headingCount = (body.match(/^#{1,4}\s+\S/gm) || []).length;
  if (headingCount >= 4) score += 6;
  else if (headingCount >= 2) score += 4;
  else if (headingCount >= 1) score += 2;

  const listCount = (body.match(/^\s*(?:[-*]|\d+\.)\s+\S/gm) || []).length;
  if (listCount >= 6) score += 5;
  else if (listCount >= 2) score += 3;

  const fenceCount = Math.floor((body.match(/^```/gm) || []).length / 2);
  if (fenceCount >= 2) score += 5;
  else if (fenceCount >= 1) score += 3;

  const guidanceSignals = [
    /\b(when to use|trigger|activates?|use this skill)\b/i,
    /\b(workflow|steps?|process|procedure)\b/i,
    /\b(never|always|must|avoid|anti-pattern|pitfall|do not)\b/i,
    /\b(verify|validation|checklist|test|output|example)\b/i,
  ];
  score += guidanceSignals.reduce((acc, re) => acc + (re.test(body) ? 1 : 0), 0);

  // 4. Metadata & trigger clarity (0-20)
  if (desc.length >= 80 && desc.length <= 600) score += 8;
  else if (desc.length >= 45 && desc.length <= 1500) score += 6;
  else score += 3;

  if (/\b(use when|when to use|use for|use this|helps?|build|debug|audit|review|design|create|deploy|manage|workflow|guide)\b/i.test(desc)) {
    score += 4;
  }
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) score += 4;
  else score += 2;

  if (!raw.includes('\uFFFD')) score += 4;

  score = Math.max(0, Math.min(100, score));
  const minScore = 68;
  if (score < minScore) {
    return { accepted: false, reason: 'low-quality-score', score };
  }

  const distilled = distillContent(raw);
  const hash = contentHash(raw);
  const simhash = simHash64(raw);
  const digest = buildDigest(name, desc, raw);
  const triggers = extractTriggers(name, desc, raw);

  return {
    accepted: true,
    slug,
    score,
    tier: qualityTier(score),
    verified: official ? 1 : 0,
    trending: installs >= 5000 ? 1 : 0,
    wordCount,
    tokenEstimate: estimateTokens(distilled),
    contentHash: hash,
    simhash,
    digest,
    triggers,
    distilled,
  };
}

export function deduplicateSkills(candidates) {
  const rank = item => (
    (item.quality_score || 0)
    + (item.verified ? 10 : 0)
    + (isRenownedRepo(item.repo) ? 4 : 0)
    + Math.min(12, Math.log10((item.installs || 0) + 1) * 1.8)
  );

  const sorted = [...candidates].sort((a, b) => (
    rank(b) - rank(a)
    || (b.quality_score || 0) - (a.quality_score || 0)
    || (b.installs || 0) - (a.installs || 0)
    || (b.word_count || 0) - (a.word_count || 0)
    || String(a.file || '').length - String(b.file || '').length
    || String(a.id || '').localeCompare(String(b.id || ''))
  ));

  const seenSlug = new Set();
  const seenHash = new Set();
  const keptSimhashes = [];
  const kept = [];
  const stats = { total: candidates.length, kept: 0, exactContentDupes: 0, slugDupes: 0, nearDupes: 0 };

  for (const item of sorted) {
    const slug = item.canonical_slug || canonicalSlug(item.name);
    if (item.content_hash && seenHash.has(item.content_hash)) {
      stats.exactContentDupes++;
      continue;
    }
    if (seenSlug.has(slug)) {
      stats.slugDupes++;
      continue;
    }
    const sh = typeof item._simhash === 'bigint' ? item._simhash : (item.content ? simHash64(item.content) : 0n);
    if (sh !== 0n) {
      let near = false;
      for (let i = 0; i < keptSimhashes.length; i++) {
        if (hammingDistance64(sh, keptSimhashes[i]) <= 5) {
          near = true;
          break;
        }
      }
      if (near) {
        stats.nearDupes++;
        continue;
      }
      keptSimhashes.push(sh);
    }
    seenSlug.add(slug);
    if (item.content_hash) seenHash.add(item.content_hash);
    kept.push(item);
  }

  stats.kept = kept.length;
  return { kept, stats };
}
