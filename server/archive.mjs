import { gunzipSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

// GitHub archives contain regular files, directories and occasionally symlinks.
// Materialize regular files only so snapshots work on Windows without link privileges.
export async function extractArchive(compressed, destination) {
  const tar = gunzipSync(compressed, { maxOutputLength: 512 * 1024 * 1024 });
  const string = b => b.toString('utf8').replace(/\0.*$/s, '');
  let extendedPath = '';
  for (let pos = 0; pos + 512 <= tar.length;) {
    const header = tar.subarray(pos, pos + 512);
    if (header.every(b => b === 0)) break;
    const size = parseInt(string(header.subarray(124, 136)).trim(), 8) || 0;
    const type = String.fromCharCode(header[156]);
    const prefix = string(header.subarray(345, 500));
    const name = extendedPath || [prefix, string(header.subarray(0, 100))].filter(Boolean).join('/');
    const body = tar.subarray(pos + 512, pos + 512 + size);
    pos += 512 + Math.ceil(size / 512) * 512;
    extendedPath = '';
    if (type === 'x') {
      const match = body.toString('utf8').match(/(?:^|\n)\d+ path=([^\n]+)/);
      if (match) extendedPath = match[1];
      continue;
    }
    const parts = name.split('/');
    if (parts.some(p => p === '..' || p.includes('\\') || p.includes(':')) || name.startsWith('/')) throw new Error('Invalid archive path');
    const target = path.join(destination, ...parts);
    if (type === '5') await mkdir(target, { recursive: true });
    else if (type === '0' || type === '\0') {
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, body);
    }
  }
}
