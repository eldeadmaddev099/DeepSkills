import { performance } from 'node:perf_hooks';
import { search, stats, aiIndex, aiBatch, aiPack } from '../server/catalog.mjs';
import { invalidateAiCache } from '../server/ai-engine.mjs';

const queries = ['frontend design', 'pdf', 'react', 'cloudflare', 'supabase', 'security'];
for (let i = 0; i < 30; i++) for (const q of queries) search({ q });

const searchSamples = [];
for (let i = 0; i < 150; i++) for (const q of queries) {
  const start = performance.now(); search({ q }); searchSamples.push(performance.now() - start);
}
searchSamples.sort((a, b) => a - b);

invalidateAiCache();
const idxColdStart = performance.now();
const idxMicro = aiIndex({ format: 'micro' });
const idxColdMs = performance.now() - idxColdStart;

const idxMap = aiIndex({ format: 'catalog-map' });
const idxTierS = aiIndex({ format: 'micro', tier: 'S' });

const idxHotSamples = [];
for (let i = 0; i < 100; i++) {
  const s = performance.now(); aiIndex({ format: 'micro' }); idxHotSamples.push(performance.now() - s);
}
idxHotSamples.sort((a, b) => a - b);

const packStart = performance.now();
const pack = await aiPack({ task: 'Build a Next.js and Supabase web app with Stripe checkout and Playwright tests', topK: 5 });
const packMs = performance.now() - packStart;

const batchStart = performance.now();
const batch = await aiBatch({ limit: 25, mode: 'distilled' });
const batchMs = performance.now() - batchStart;

const st = stats();
console.log(JSON.stringify({
  records: st.total,
  cachedLocally: st.cachedLocally,
  providers: st.providers.length,
  avgQuality: st.avgQuality,
  tiers: st.tiers,
  searchQueries: searchSamples.length,
  searchMedianMs: Number(searchSamples[Math.floor(searchSamples.length * 0.5)].toFixed(3)),
  searchP95Ms: Number(searchSamples[Math.floor(searchSamples.length * 0.95)].toFixed(3)),
  aiIndexColdMs: Number(idxColdMs.toFixed(3)),
  aiIndexHotMedianMs: Number(idxHotSamples[Math.floor(idxHotSamples.length * 0.5)].toFixed(3)),
  aiMicroAllTokens: idxMicro.estimatedTokens,
  aiTierSMicroTokens: idxTierS.estimatedTokens,
  aiCatalogMapTokens: idxMap.estimatedTokens,
  aiBatch25SkillsMs: Number(batchMs.toFixed(3)),
  aiBatch25Tokens: batch.estimatedTokens,
  aiTaskPack5SkillsMs: Number(packMs.toFixed(3)),
  aiTaskPackTokens: pack.estimatedTokens,
}, null, 2));
