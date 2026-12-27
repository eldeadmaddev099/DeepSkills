export const sources = [
  // Claude / Anthropic
  { id: 'anthropic', repo: 'anthropics/skills', label: 'Anthropic', provider: 'Claude', color: '#e4a788', official: true },
  { id: 'work', repo: 'anthropics/knowledge-work-plugins', label: 'Claude Work', provider: 'Claude', color: '#d59ac5', official: true },
  { id: 'claude-plugins', repo: 'anthropics/claude-plugins-official', label: 'Claude Plugins', provider: 'Claude', color: '#e59978', official: true },
  { id: 'claude-code', repo: 'anthropics/claude-code', label: 'Claude Code', provider: 'Claude', color: '#f0b28e', official: true },

  // OpenAI
  { id: 'openai', repo: 'openai/skills', label: 'OpenAI', provider: 'OpenAI', color: '#78cbb0', official: true },

  // Google / Gemini / Firebase / Flutter / Chrome
  { id: 'google', repo: 'google/skills', label: 'Google', provider: 'Google', color: '#6ba4ff', official: true },
  { id: 'google-gemini', repo: 'google-gemini/gemini-skills', label: 'Gemini', provider: 'Google', color: '#7c9dff', official: true },
  { id: 'google-workspace', repo: 'googleworkspace/cli', label: 'Google Workspace', provider: 'Google', color: '#62b3ff', official: true },
  { id: 'google-stitch', repo: 'google-labs-code/stitch-skills', label: 'Google Stitch', provider: 'Google', color: '#79c2ff', official: true },
  { id: 'google-chrome', repo: 'googlechrome/modern-web-guidance', label: 'Chrome Web', provider: 'Google', color: '#58b4e8', official: true },
  { id: 'firebase', repo: 'firebase/agent-skills', label: 'Firebase', provider: 'Firebase', color: '#f5b041', official: true },
  { id: 'flutter', repo: 'flutter/agent-plugins', label: 'Flutter', provider: 'Flutter', color: '#54c5f8', official: true },
  { id: 'dart', repo: 'dart-lang/skills', label: 'Dart', provider: 'Flutter', color: '#40c4ff', official: true },

  // Microsoft / Azure / Playwright / .NET
  { id: 'microsoft', repo: 'microsoft/skills', label: 'Microsoft', provider: 'Microsoft', color: '#80b8f4', official: true },
  { id: 'azure', repo: 'microsoft/azure-skills', label: 'Microsoft Azure', provider: 'Microsoft', color: '#56a8f5', official: true },
  { id: 'playwright', repo: 'microsoft/playwright-cli', label: 'Playwright', provider: 'Microsoft', color: '#45ba4b', official: true },
  { id: 'dotnet', repo: 'dotnet/skills', label: '.NET', provider: 'Microsoft', color: '#9c78f2', official: true },

  // Vercel / Next.js / AI SDK
  { id: 'vercel', repo: 'vercel-labs/agent-skills', label: 'Vercel', provider: 'Vercel', color: '#c9d0dc', official: true },
  { id: 'vercel-browser', repo: 'vercel-labs/agent-browser', label: 'Agent Browser', provider: 'Vercel', color: '#dbe1ec', official: true },
  { id: 'vercel-cli', repo: 'vercel-labs/skills', label: 'Vercel CLI', provider: 'Vercel', color: '#bfc5ce', official: true },
  { id: 'nextjs', repo: 'vercel/next.js', label: 'Next.js', provider: 'Vercel', color: '#e2e6ee', official: true },
  { id: 'vercel-ai', repo: 'vercel/ai', label: 'Vercel AI SDK', provider: 'Vercel', color: '#d0d7e3', official: true },
  { id: 'turborepo', repo: 'vercel/turborepo', label: 'Turborepo', provider: 'Vercel', color: '#ef4444', official: true },

  // GitHub & Cursor & Hugging Face
  { id: 'github', repo: 'github/awesome-copilot', label: 'GitHub', provider: 'GitHub', color: '#a9a2e9', official: true },
  { id: 'cursor', repo: 'cursor/plugins', label: 'Cursor', provider: 'Cursor', color: '#b8a8ff', official: true },
  { id: 'hf', repo: 'huggingface/skills', label: 'Hugging Face', provider: 'Hugging Face', color: '#e8c46d', official: true },

  // Cloud & Infrastructure
  { id: 'cloudflare', repo: 'cloudflare/skills', label: 'Cloudflare', provider: 'Cloudflare', color: '#f38020', official: true },
  { id: 'cloudflare-sec', repo: 'cloudflare/security-audit-skill', label: 'Cloudflare Security', provider: 'Cloudflare', color: '#f6993f', official: true },
  { id: 'aws', repo: 'aws/agent-toolkit-for-aws', label: 'AWS', provider: 'AWS', color: '#ff9900', official: true },
  { id: 'hashicorp', repo: 'hashicorp/agent-skills', label: 'HashiCorp', provider: 'HashiCorp', color: '#8c9eff', official: true },
  { id: 'netlify', repo: 'netlify/context-and-tools', label: 'Netlify', provider: 'Netlify', color: '#38d9c0', official: true },
  { id: 'grafana', repo: 'grafana/skills', label: 'Grafana', provider: 'Grafana', color: '#f47b20', official: true },

  // Databases & Backend Platforms
  { id: 'supabase', repo: 'supabase/agent-skills', label: 'Supabase', provider: 'Supabase', color: '#3ecf8e', official: true },
  { id: 'prisma', repo: 'prisma/skills', label: 'Prisma', provider: 'Prisma', color: '#5a67d8', official: true },
  { id: 'neon', repo: 'neondatabase/agent-skills', label: 'Neon', provider: 'Neon', color: '#00e599', official: true },
  { id: 'convex', repo: 'convex/agent-skills', label: 'Convex', provider: 'Convex', color: '#f3722c', official: true },
  { id: 'upstash', repo: 'upstash/skills', label: 'Upstash', provider: 'Upstash', color: '#00e9a3', official: true },
  { id: 'mongodb', repo: 'mongodb/agent-skills', label: 'MongoDB', provider: 'MongoDB', color: '#4db33d', official: true },
  { id: 'redis', repo: 'redis/agent-skills', label: 'Redis', provider: 'Redis', color: '#e5534b', official: true },
  { id: 'clickhouse', repo: 'clickhouse/agent-skills', label: 'ClickHouse', provider: 'ClickHouse', color: '#ffcc01', official: true },
  { id: 'elastic', repo: 'elastic/agent-skills', label: 'Elastic', provider: 'Elastic', color: '#2ec4b6', official: true },

  // Auth, Payments, Observability & APIs
  { id: 'stripe', repo: 'stripe/ai', label: 'Stripe', provider: 'Stripe', color: '#7a73ff', official: true },
  { id: 'clerk', repo: 'clerk/skills', label: 'Clerk', provider: 'Clerk', color: '#6c47ff', official: true },
  { id: 'better-auth', repo: 'better-auth/skills', label: 'Better Auth', provider: 'Better Auth', color: '#b4c0d8', official: true },
  { id: 'sentry', repo: 'getsentry/skills', label: 'Sentry', provider: 'Sentry', color: '#9c73ff', official: true },
  { id: 'resend', repo: 'resend/resend-skills', label: 'Resend', provider: 'Resend', color: '#d4d4dc', official: true },
  { id: 'firecrawl', repo: 'firecrawl/skills', label: 'Firecrawl', provider: 'Firecrawl', color: '#ff6b35', official: true },
  { id: 'apify', repo: 'apify/agent-skills', label: 'Apify', provider: 'Apify', color: '#97d700', official: true },
  { id: 'slack', repo: 'slackapi/slack-skills-plugin', label: 'Slack', provider: 'Slack', color: '#e01e5a', official: true },

  // Frontend, Mobile, Media & AI Frameworks
  { id: 'shadcn', repo: 'shadcn-ui/ui', label: 'shadcn/ui', provider: 'shadcn/ui', color: '#d8dbe2', official: true },
  { id: 'expo', repo: 'expo/skills', label: 'Expo', provider: 'Expo', color: '#8f9bff', official: true },
  { id: 'remotion', repo: 'remotion-dev/skills', label: 'Remotion', provider: 'Remotion', color: '#0b84f3', official: true },
  { id: 'gsap', repo: 'greensock/gsap-skills', label: 'GSAP', provider: 'GSAP', color: '#88ce02', official: true },
  { id: 'angular', repo: 'angular/skills', label: 'Angular', provider: 'Angular', color: '#dd0031', official: true },
  { id: 'vuejs', repo: 'vuejs-ai/skills', label: 'Vue.js', provider: 'Vue.js', color: '#42b883', official: true },
  { id: 'obsidian', repo: 'obsidianmd/obsidian-skills', label: 'Obsidian', provider: 'Obsidian', color: '#a882ff', official: true },
  { id: 'langchain', repo: 'langchain-ai/langchain-skills', label: 'LangChain', provider: 'LangChain', color: '#38bdf8', official: true },
  { id: 'elevenlabs', repo: 'elevenlabs/skills', label: 'ElevenLabs', provider: 'ElevenLabs', color: '#c4c7d0', official: true },
  { id: 'nvidia', repo: 'nvidia/skills', label: 'NVIDIA', provider: 'NVIDIA', color: '#76b900', official: true },
  { id: 'unity', repo: 'unity-technologies/skills', label: 'Unity', provider: 'Unity', color: '#c5cbd6', official: true },
  { id: 'shopify', repo: 'shopify/shopify-ai-toolkit', label: 'Shopify', provider: 'Shopify', color: '#95bf47', official: true },
  { id: 'sanity', repo: 'sanity-io/agent-toolkit', label: 'Sanity', provider: 'Sanity', color: '#f03e2f', official: true },
  { id: 'wordpress', repo: 'wordpress/agent-skills', label: 'WordPress', provider: 'WordPress', color: '#3858e9', official: true },
  { id: 'trailofbits', repo: 'trailofbits/skills', label: 'Trail of Bits', provider: 'Security', color: '#f87171', official: true },
  { id: 'browser-use', repo: 'browser-use/browser-use', label: 'Browser Use', provider: 'Browser Use', color: '#60a5fa', official: true },

  // Top Verified Trending Frameworks
  { id: 'superpowers', repo: 'obra/superpowers', label: 'Superpowers', provider: 'Superpowers', color: '#c084fc', official: false },
];

export const PROVIDER_COLORS = {
  Claude: '#e4a788',
  OpenAI: '#78cbb0',
  Google: '#6ba4ff',
  Microsoft: '#80b8f4',
  Vercel: '#c9d0dc',
  GitHub: '#a9a2e9',
  Cloudflare: '#f38020',
  AWS: '#ff9900',
  Cursor: '#b8a8ff',
  'Hugging Face': '#e8c46d',
  Firebase: '#f5b041',
  Flutter: '#54c5f8',
  Supabase: '#3ecf8e',
  Stripe: '#7a73ff',
  Prisma: '#5a67d8',
  Neon: '#00e599',
  Convex: '#f3722c',
  Clerk: '#6c47ff',
  'Better Auth': '#b4c0d8',
  Expo: '#8f9bff',
  'shadcn/ui': '#d8dbe2',
  Remotion: '#0b84f3',
  Sentry: '#9c73ff',
  Firecrawl: '#ff6b35',
  Obsidian: '#a882ff',
  GSAP: '#88ce02',
  LangChain: '#38bdf8',
  Upstash: '#00e9a3',
  Elastic: '#2ec4b6',
  HashiCorp: '#8c9eff',
  MongoDB: '#4db33d',
  Redis: '#e5534b',
  ClickHouse: '#ffcc01',
  Grafana: '#f47b20',
  Shopify: '#95bf47',
  Sanity: '#f03e2f',
  Resend: '#d4d4dc',
  Netlify: '#38d9c0',
  ElevenLabs: '#c4c7d0',
  NVIDIA: '#76b900',
  Unity: '#c5cbd6',
  Angular: '#dd0031',
  'Vue.js': '#42b883',
  WordPress: '#3858e9',
  Slack: '#e01e5a',
  Apify: '#97d700',
  'Browser Use': '#60a5fa',
  Security: '#f87171',
  Superpowers: '#c084fc',
  Trending: '#a18aff',
};

const sourceById = new Map(sources.map(s => [s.id, s]));
const sourceByRepo = new Map(sources.map(s => [s.repo.toLowerCase(), s]));

export function resolveProvider(sourceId, repo = '') {
  const direct = sourceById.get(sourceId) || sourceByRepo.get(String(repo || '').toLowerCase());
  if (direct) return direct.provider;
  const org = String(repo || sourceId || '').split('/')[0].toLowerCase();
  if (org === 'anthropics' || org === 'claude-office-skills') return 'Claude';
  if (org === 'openai') return 'OpenAI';
  if (org === 'google' || org.startsWith('google-') || org === 'googleworkspace' || org === 'googlechrome' || org === 'genkit-ai') return 'Google';
  if (org === 'microsoft' || org === 'dotnet') return 'Microsoft';
  if (org === 'vercel' || org === 'vercel-labs') return 'Vercel';
  if (org === 'github') return 'GitHub';
  if (org === 'cloudflare') return 'Cloudflare';
  if (org === 'aws' || org === 'awslabs') return 'AWS';
  if (org === 'cursor') return 'Cursor';
  if (org === 'huggingface') return 'Hugging Face';
  if (org === 'firebase') return 'Firebase';
  if (org === 'flutter' || org === 'dart-lang') return 'Flutter';
  if (org === 'supabase') return 'Supabase';
  if (org === 'stripe') return 'Stripe';
  if (org === 'prisma') return 'Prisma';
  if (org === 'neondatabase') return 'Neon';
  if (org === 'convex') return 'Convex';
  if (org === 'clerk') return 'Clerk';
  if (org === 'better-auth') return 'Better Auth';
  if (org === 'expo') return 'Expo';
  if (org === 'shadcn-ui' || org === 'shadcn') return 'shadcn/ui';
  if (org === 'remotion-dev') return 'Remotion';
  if (org === 'sentry' || org === 'getsentry') return 'Sentry';
  if (org === 'firecrawl') return 'Firecrawl';
  if (org === 'obsidianmd') return 'Obsidian';
  if (org === 'greensock') return 'GSAP';
  if (org === 'langchain-ai') return 'LangChain';
  if (org === 'upstash') return 'Upstash';
  if (org === 'elastic') return 'Elastic';
  if (org === 'hashicorp') return 'HashiCorp';
  if (org === 'mongodb') return 'MongoDB';
  if (org === 'redis') return 'Redis';
  if (org === 'clickhouse') return 'ClickHouse';
  if (org === 'grafana') return 'Grafana';
  if (org === 'shopify') return 'Shopify';
  if (org === 'sanity-io') return 'Sanity';
  if (org === 'resend') return 'Resend';
  if (org === 'netlify') return 'Netlify';
  if (org === 'elevenlabs') return 'ElevenLabs';
  if (org === 'nvidia') return 'NVIDIA';
  if (org === 'unity-technologies') return 'Unity';
  if (org === 'angular') return 'Angular';
  if (org === 'vuejs-ai') return 'Vue.js';
  if (org === 'wordpress') return 'WordPress';
  if (org === 'slackapi') return 'Slack';
  if (org === 'apify') return 'Apify';
  if (org === 'browser-use') return 'Browser Use';
  if (org === 'trailofbits') return 'Security';
  if (String(repo || '').toLowerCase() === 'obra/superpowers') return 'Superpowers';
  return 'Trending';
}

export function providerColor(provider) {
  return PROVIDER_COLORS[provider] || '#a18aff';
}
