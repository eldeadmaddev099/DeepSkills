import { performance } from 'node:perf_hooks';
import { search, stats } from '../server/catalog.mjs';
const queries = ['frontend design', 'pdf', 'react', 'data analysis', 'animation', 'research'];
for (let i = 0; i < 50; i++) for (const q of queries) search({ q });
const samples = [];
for (let i = 0; i < 200; i++) for (const q of queries) {
  const start = performance.now(); search({ q }); samples.push(performance.now() - start);
}
samples.sort((a,b) => a-b);
console.log(JSON.stringify({ records: stats().total, queries: samples.length, medianMs: samples[Math.floor(samples.length*.5)], p95Ms: samples[Math.floor(samples.length*.95)] }, null, 2));
