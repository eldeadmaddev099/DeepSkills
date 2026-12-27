#!/usr/bin/env node
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { search, recommend, getSkill, skillContent, installSkill, stats, syncSource } from './catalog.mjs';
import { sources } from './sources.mjs';
import { theme, color, printBanner } from '../scripts/cli-theme.mjs';
const [command = 'help', ...args] = process.argv.slice(2);
try {
  switch (command) {
    case 'search': console.log(JSON.stringify(search({ q: args.join(' '), limit: 20 }), null, 2)); break;
    case 'recommend': console.log(JSON.stringify(recommend(args.join(' ')), null, 2)); break;
    case 'show': {
      const skill = getSkill(args[0]);
      if (!skill) throw new Error('Skill not found');
      console.log(await skillContent(skill)); break;
    }
    case 'install': {
      const skill = getSkill(args[0]);
      if (!skill) throw new Error('Skill not found');
      console.log(await installSkill(skill, path.resolve(args[1] || process.env.DEEPSKILLS_WORKSPACE || '.'))); break;
    }
    case 'sources': console.log(JSON.stringify(stats().sources, null, 2)); break;
    case 'sync': {
      const selected = args.length ? sources.filter(s => args.includes(s.id)) : sources;
      if (!selected.length) throw new Error('Unknown source');
      for (const source of selected) console.log(source.id, await syncSource(source), 'skills');
      break;
    }
      default: {
        try {
          const columns = process.stdout.columns || 80;
          const banner = await fs.readFile(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'banner.txt'), 'utf8');
          printBanner(banner, columns);
        } catch {}
        console.log('\n' + color('  DeepSkills CLI', theme.violetStrong));
        console.log(color('  search <query>', theme.text) + color('         Search the skill library', theme.muted));
        console.log(color('  recommend <task>', theme.text) + color('       Rank skills for a task', theme.muted));
        console.log(color('  show <id>', theme.text) + color('             Print skill instructions', theme.muted));
        console.log(color('  install <id> [path]', theme.text) + color('    Install a skill', theme.muted));
        console.log(color('  sources', theme.text) + color('               List configured sources', theme.muted));
        console.log(color('  sync [source-id ...]', theme.text) + color('   Refresh skill sources', theme.muted));
        break;
      }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
