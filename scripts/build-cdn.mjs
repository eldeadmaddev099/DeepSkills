import fs from 'node:fs/promises';
import path from 'node:path';
import { aiIndex, stats } from '../server/catalog.mjs';

const distDir = path.resolve('dist');
const cdnDir = path.join(distDir, 'cdn');
await fs.mkdir(cdnDir, { recursive: true });

const files = [
  ['llms.txt', aiIndex({ format: 'llms' }).text + '\n'],
  ['cdn/index.txt', aiIndex({ format: 'micro' }).text + '\n'],
  ['cdn/map.txt', aiIndex({ format: 'catalog-map' }).text + '\n'],
  ['cdn/tier-s.txt', aiIndex({ format: 'micro', tier: 'S' }).text + '\n'],
  ['cdn/trending.txt', aiIndex({ format: 'compact', trendingOnly: true, limit: 200 }).text + '\n'],
  ['cdn/stats.json', JSON.stringify(stats()) + '\n'],
  ['cdn/catalog.json', JSON.stringify(aiIndex({ format: 'json', tier: 'S' })) + '\n'],
];

for (const [rel, body] of files) {
  await fs.writeFile(path.join(distDir, rel), body, 'utf8');
}

const totalBytes = files.reduce((acc, [, b]) => acc + Buffer.byteLength(b), 0);
console.log(`Built ${files.length} static CDN assets in dist/ (${(totalBytes / 1024).toFixed(1)} KB total)`);
