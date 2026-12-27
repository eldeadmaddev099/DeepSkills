import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DEEPSKILLS_DATA ||= path.join(root, '.deepskills');
await import('./mcp.mjs');
