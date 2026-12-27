export const collections = [
  { id: 'trending-top', name: 'Top trending skills', category: 'Development', description: 'Most installed, highest-quality skills across Claude, Vercel, Google, Microsoft, and open-source.', terms: ['agent-browser', 'frontend-design', 'vercel-react-best-practices', 'remotion-best-practices', 'web-design-guidelines', 'tdd'] },
  { id: 'claude-core', name: 'Claude & Agent mastery', category: 'AI & ML', description: 'Official Anthropic, Claude Code, MCP, and multi-agent engineering workflows.', terms: ['frontend-design', 'skill-creator', 'mcp-builder', 'pdf', 'docx', 'pptx'] },
  { id: 'web', name: 'Frontend & UI craft', category: 'Design', description: 'Interface design, shadcn/ui, animations, typography, and web quality engineering.', terms: ['frontend-design', 'web-design-guidelines', 'shadcn', 'ui-ux-pro-max', 'gsap-core', 'threejs-fundamentals'] },
  { id: 'fullstack', name: 'Full-stack & Cloud', category: 'Cloud & DevOps', description: 'Next.js, Cloudflare Workers, Supabase, Prisma, Neon, Firebase, and AWS production patterns.', terms: ['vercel-react-best-practices', 'next-best-practices', 'cloudflare', 'supabase-postgres-best-practices', 'azure-ai', 'better-auth-best-practices'] },
  { id: 'office', name: 'Office & Documents', category: 'Documents', description: 'Workflows for PDFs, spreadsheets, slide decks, Obsidian notes, and architecture diagrams.', terms: ['pdf', 'docx', 'pptx', 'xlsx', 'obsidian-markdown'] },
  { id: 'security-qa', name: 'Security & Testing', category: 'Security', description: 'Security auditing, Playwright browser testing, TDD, and systematic code review.', terms: ['playwright-cli', 'security-review', 'code-review', 'systematic-debugging', 'diagnosing-bugs'] },
];

export function getCollections(db) {
  const lookup = db.prepare(`
    SELECT id, name, canonical_slug, description, digest, category, source, provider, repo, file, revision,
           quality_score, quality_tier, installs, verified, trending
    FROM skills
    WHERE lower(name)=lower(?) OR canonical_slug=lower(?)
    ORDER BY quality_score DESC, installs DESC
    LIMIT 1
  `);
  return collections.map(({ terms, ...c }) => ({
    ...c,
    skills: terms.map(t => lookup.get(t, t)).filter(Boolean),
  }));
}
