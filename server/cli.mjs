#!/usr/bin/env node
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { search, recommend, getSkill, skillContent, installSkill, stats, syncSource } from './catalog.mjs';
import { sources } from './sources.mjs';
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
        try { console.log((await fs.readFile(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'banner.txt'), 'utf8')).trimEnd()); } catch {}
        console.log('\n  DeepSkills CLI');
        console.log('  search <query>         Search the skill library');
        console.log('  recommend <task>       Rank skills for a task');
        console.log('  show <id>             Print skill instructions');
        console.log('  install <id> [path]    Install a skill');
        console.log('  sources               List configured sources');
        console.log('  sync [source-id ...]   Refresh skill sources');
        break;
      }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
