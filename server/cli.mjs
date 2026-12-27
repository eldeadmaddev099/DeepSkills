#!/usr/bin/env node
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  search,
  recommend,
  getSkill,
  skillContent,
  installSkill,
  installSkillsBatch,
  stats,
  syncSource,
  aiIndex,
  aiBatch,
  aiPack,
  trendingSkills,
} from './catalog.mjs';
import { sources } from './sources.mjs';
import { theme, color, printBanner } from '../scripts/cli-theme.mjs';

const [command = 'help', ...args] = process.argv.slice(2);
try {
  switch (command) {
    case 'search': console.log(JSON.stringify(search({ q: args.join(' '), limit: 20 }), null, 2)); break;
    case 'recommend': console.log(JSON.stringify(recommend(args.join(' '), 12), null, 2)); break;
    case 'trending': console.log(JSON.stringify(trendingSkills({ limit: Number(args[0]) || 25 }), null, 2)); break;
    case 'index': {
      const format = (args.find(a => a.startsWith('--format=')) || '--format=compact').slice(9);
      const tier = (args.find(a => a.startsWith('--tier=')) || '').slice(7);
      const provider = (args.find(a => a.startsWith('--provider=')) || '').slice(11);
      const idx = aiIndex({ format, tier, provider });
      console.log(format === 'json' ? JSON.stringify(idx, null, 2) : idx.text);
      break;
    }
    case 'batch': {
      const mode = (args.find(a => a.startsWith('--mode=')) || '--mode=distilled').slice(7);
      const refs = args.filter(a => !a.startsWith('--'));
      const res = await aiBatch({ ids: refs, names: refs, mode });
      console.log(res.bundle);
      break;
    }
    case 'pack': {
      const task = args.join(' ');
      const res = await aiPack({ task });
      console.log(res.pack);
      break;
    }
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
    case 'install-trending': {
      const count = Math.min(50, Math.max(1, Number(args[0]) || 15));
      const ws = path.resolve(args[1] || process.env.DEEPSKILLS_WORKSPACE || '.');
      const top = trendingSkills({ limit: count });
      console.log(JSON.stringify(await installSkillsBatch(top, ws), null, 2));
      break;
    }
    case 'sources': console.log(JSON.stringify(stats().providers, null, 2)); break;
    case 'status': console.log(JSON.stringify(stats(), null, 2)); break;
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
      console.log(color('  search <query>', theme.text) + color('              Search high-quality skills', theme.muted));
      console.log(color('  recommend <task>', theme.text) + color('            Rank top skills for a task', theme.muted));
      console.log(color('  trending [limit]', theme.text) + color('            List top trending skills', theme.muted));
      console.log(color('  index [--tier=S] [--format=]', theme.text) + color(' Print full fast AI index', theme.muted));
      console.log(color('  pack <task>', theme.text) + color('                 One-shot multi-skill AI context pack', theme.muted));
      console.log(color('  batch <id|name ...>', theme.text) + color('         Read multiple skills in one shot', theme.muted));
      console.log(color('  show <id|name>', theme.text) + color('              Print full skill instructions', theme.muted));
      console.log(color('  install <id|name> [path]', theme.text) + color('    Install a skill into workspace', theme.muted));
      console.log(color('  install-trending [n] [path]', theme.text) + color(' Batch install top trending skills', theme.muted));
      console.log(color('  sources / status', theme.text) + color('            Show providers and quality stats', theme.muted));
      console.log(color('  sync [source-id ...]', theme.text) + color('        Refresh official skill sources', theme.muted));
      break;
    }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
