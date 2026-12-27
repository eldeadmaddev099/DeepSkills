#!/usr/bin/env node
import path from 'node:path';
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
    default: console.log('DeepSkills\n  search <query>\n  recommend <task>\n  show <id>\n  install <id> [workspace]\n  sources\n  sync [source-id ...]');
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
