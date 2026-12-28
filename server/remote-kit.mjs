import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  db,
  getSkill,
  skillContent,
  search,
  recommend,
  stats,
  aiIndex,
  aiBatch,
  aiPack,
  trendingSkills,
} from './catalog.mjs';
import { listPlugins } from './plugins.mjs';
import { searchTools } from './registry.mjs';
import { distillContent, canonicalSlug } from './quality.mjs';

const FALLBACK_BANNER = ` ██████████                                █████████  █████       ███  ████  ████         
░░███░░░░███                              ███░░░░░███░░███       ░░░  ░░███ ░░███         
 ░███   ░░███  ██████   ██████  ████████ ░███    ░░░  ░███ █████ ████  ░███  ░███   █████ 
 ░███    ░███ ███░░███ ███░░███░░███░░███░░█████████  ░███░░███ ░░███  ░███  ░███  ███░░  
 ░███    ░███░███████ ░███████  ░███ ░███ ░░░░░░░░███ ░██████░   ░███  ░███  ░███ ░░█████ 
 ░███    ███ ░███░░░  ░███░░░   ░███ ░███ ███    ░███ ░███░░███  ░███  ░███  ░███  ░░░░███
 ██████████  ░░██████ ░░██████  ░███████ ░░█████████  ████ █████ █████ █████ █████ ██████ 
░░░░░░░░░░    ░░░░░░   ░░░░░░   ░███░░░   ░░░░░░░░░  ░░░░ ░░░░░ ░░░░░ ░░░░░ ░░░░░ ░░░░░░  
                                ░███                                                      
                                █████                                                     
                               ░░░░░`;

function loadBannerText() {
  try {
    const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'banner.txt');
    return readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trimEnd();
  } catch {
    return FALLBACK_BANNER;
  }
}

const REMOTE_MCP_TOOLS = [
  {
    name: 'read_all_skills_index',
    description: 'Read ALL curated high-quality skills in ONE fast call. Formats: micro (lowest tokens), catalog-map (~1k tokens), compact, grouped, llms, or json.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['micro', 'catalog-map', 'compact', 'grouped', 'llms', 'json'] },
        category: { type: 'string' },
        provider: { type: 'string' },
        tier: { type: 'string', enum: ['S', 'A', 'B'] },
        minQuality: { type: 'number', minimum: 0, maximum: 100 },
        trendingOnly: { type: 'boolean' },
        verifiedOnly: { type: 'boolean' },
        limit: { type: 'number', minimum: 1, maximum: 5000 },
        offset: { type: 'number', minimum: 0 },
      },
    },
  },
  {
    name: 'pack_skills_for_task',
    description: 'One-shot workflow: finds top matching high-quality skills for a natural-language task and returns their distilled/full instructions + 15 related index entries.',
    inputSchema: {
      type: 'object',
      properties: {
        task: { type: 'string' },
        topK: { type: 'number', minimum: 1, maximum: 15 },
        indexCount: { type: 'number', minimum: 0, maximum: 100 },
        mode: { type: 'string', enum: ['distilled', 'full'] },
        maxTokens: { type: 'number', minimum: 1000, maximum: 120000 },
      },
      required: ['task'],
    },
  },
  {
    name: 'read_skills_batch',
    description: 'Read multiple skills at once (by IDs, names, category, or provider) in distilled, full, or digest mode.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' } },
        names: { type: 'array', items: { type: 'string' } },
        category: { type: 'string' },
        provider: { type: 'string' },
        mode: { type: 'string', enum: ['distilled', 'full', 'digest'] },
        maxTokens: { type: 'number', minimum: 1000, maximum: 150000 },
        limit: { type: 'number', minimum: 1, maximum: 250 },
      },
    },
  },
  {
    name: 'get_trending_skills',
    description: 'List top trending high-quality skills ranked by installs across Claude and all major providers.',
    inputSchema: {
      type: 'object',
      properties: {
        provider: { type: 'string' },
        category: { type: 'string' },
        limit: { type: 'number', minimum: 1, maximum: 200 },
      },
    },
  },
  {
    name: 'recommend_skills',
    description: 'Rank relevant high-quality skills for a natural-language task.',
    inputSchema: { type: 'object', properties: { task: { type: 'string' }, limit: { type: 'number', minimum: 1, maximum: 40 } }, required: ['task'] },
  },
  {
    name: 'search_skills',
    description: 'Search the complete curated DeepSkills catalog by keyword, category, provider, quality tier, or sort.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        category: { type: 'string' },
        provider: { type: 'string' },
        tier: { type: 'string', enum: ['S', 'A', 'B'] },
        trendingOnly: { type: 'boolean' },
        sort: { type: 'string', enum: ['featured', 'trending', 'quality', 'name'] },
        limit: { type: 'number', minimum: 1, maximum: 100 },
        offset: { type: 'number', minimum: 0 },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_skill',
    description: 'Open complete SKILL.md instructions and metadata for any skill ID or name.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'catalog_status',
    description: 'Return exact curated skill totals, quality tiers, provider counts, and CDN endpoints.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_sources',
    description: 'List indexed providers and source status.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'search_plugins',
    description: 'Search indexed plugin manifests across Claude, Codex, and official providers.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  },
  {
    name: 'search_mcp_registry',
    description: 'DeepSkills: Search the public MCP server registry (registry.modelcontextprotocol.io).',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  },
  {
    name: 'hub_route_task',
    description: 'DeepSkills Cloud Router: given a natural-language task, returns matching DeepSkills skills plus public MCP registry suggestions. For local stdio MCP federation (hub_call_tool), connect the local DeepSkills stdio server.',
    inputSchema: {
      type: 'object',
      properties: {
        task: { type: 'string' },
        includeRegistry: { type: 'boolean' },
        topSkills: { type: 'number', minimum: 1, maximum: 10 },
      },
      required: ['task'],
    },
  },
];

const REMOTE_MCP_RESOURCES = [
  { uri: 'deepskills://index/all', name: 'DeepSkills Complete Micro Index', description: 'Ultra-compact index of every curated skill.', mimeType: 'text/plain' },
  { uri: 'deepskills://index/map', name: 'DeepSkills Catalog Map', description: '1k-token provider and category map.', mimeType: 'text/plain' },
  { uri: 'deepskills://index/tier-s', name: 'DeepSkills Tier-S Premier Skills', description: 'Elite Tier-S (89-100) official and trending skills.', mimeType: 'text/plain' },
  { uri: 'deepskills://index/trending', name: 'DeepSkills Trending Skills Index', description: 'Top trending skills across providers.', mimeType: 'text/plain' },
  { uri: 'deepskills://llms.txt', name: 'DeepSkills llms.txt', description: 'LLM-optimized markdown directory.', mimeType: 'text/markdown' },
];

export function resolveBaseUrl(req) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '127.0.0.1:4173').split(',')[0].trim();
  return `${proto}://${host}`;
}

async function dispatchMcpRpc(msg, baseUrl) {
  if (!msg || typeof msg !== 'object') {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }
  if (msg.id === undefined) return null; // Notification

  try {
    let result;
    if (msg.method === 'initialize') {
      result = {
        protocolVersion: ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'].includes(msg.params?.protocolVersion)
          ? msg.params.protocolVersion
          : '2025-06-18',
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'deepskills-cloud', version: '2.3.0' },
      };
    } else if (msg.method === 'ping') {
      result = {};
    } else if (msg.method === 'tools/list') {
      result = { tools: REMOTE_MCP_TOOLS };
    } else if (msg.method === 'resources/list') {
      result = { resources: REMOTE_MCP_RESOURCES };
    } else if (msg.method === 'resources/read') {
      const uri = String(msg.params?.uri || '');
      let data = '';
      let mimeType = 'text/plain';
      if (uri === 'deepskills://index/all') data = aiIndex({ format: 'micro' }).text;
      else if (uri === 'deepskills://index/map') data = aiIndex({ format: 'catalog-map' }).text;
      else if (uri === 'deepskills://index/tier-s') data = aiIndex({ format: 'compact', tier: 'S' }).text;
      else if (uri === 'deepskills://index/trending') data = aiIndex({ format: 'compact', trendingOnly: true }).text;
      else if (uri === 'deepskills://llms.txt') { data = aiIndex({ format: 'llms' }).text; mimeType = 'text/markdown'; }
      else throw new Error('Unknown resource URI');
      result = { contents: [{ uri, mimeType, text: data }] };
    } else if (msg.method === 'tools/call') {
      const a = msg.params?.arguments || {};
      const name = msg.params?.name;

      if (name === 'read_all_skills_index') {
        const format = String(a.format || 'micro');
        const idx = aiIndex({
          format,
          category: String(a.category || ''),
          provider: String(a.provider || ''),
          tier: String(a.tier || ''),
          minQuality: Number(a.minQuality) || 0,
          trendingOnly: Boolean(a.trendingOnly),
          verifiedOnly: Boolean(a.verifiedOnly),
          limit: Number(a.limit) || 0,
          offset: Number(a.offset) || 0,
        });
        const text = format === 'json'
          ? JSON.stringify(idx)
          : `${idx.text}\n\n# Meta: returned=${idx.returned}/${idx.totalMatching} catalogTotal=${idx.catalogTotal} tokens~${idx.estimatedTokens} elapsed=${idx.elapsedMs}ms`;
        result = { content: [{ type: 'text', text }] };
      } else if (name === 'pack_skills_for_task') {
        const packed = await aiPack({
          task: String(a.task || ''),
          topK: Math.min(15, Number(a.topK) || 5),
          indexCount: a.indexCount !== undefined ? Number(a.indexCount) : 15,
          mode: String(a.mode || 'distilled'),
          maxTokens: Number(a.maxTokens) || 14000,
        });
        result = { content: [{ type: 'text', text: `${packed.pack}\n\n# Meta: loaded=${packed.loadedCount} related=${packed.relatedCount} catalogTotal=${packed.catalogTotal} tokens~${packed.estimatedTokens} elapsed=${packed.elapsedMs}ms` }] };
      } else if (name === 'read_skills_batch') {
        const batch = await aiBatch({
          ids: Array.isArray(a.ids) ? a.ids : [],
          names: Array.isArray(a.names) ? a.names : [],
          category: String(a.category || ''),
          provider: String(a.provider || ''),
          mode: String(a.mode || 'distilled'),
          maxTokens: Number(a.maxTokens) || 32000,
          limit: Number(a.limit) || 15,
        });
        result = { content: [{ type: 'text', text: `${batch.bundle}\n\n# Meta: count=${batch.count} mode=${batch.mode} tokens~${batch.estimatedTokens} elapsed=${batch.elapsedMs}ms` }] };
      } else {
        let value;
        if (name === 'get_trending_skills') {
          const items = trendingSkills({ provider: String(a.provider || ''), category: String(a.category || ''), limit: Number(a.limit) || 30 });
          value = { catalogTotal: stats().total, returned: items.length, items };
        } else if (name === 'search_plugins') {
          value = listPlugins(db, String(a.query || '')).slice(0, 50);
        } else if (name === 'search_mcp_registry') {
          value = await searchTools(String(a.query || ''));
        } else if (name === 'recommend_skills') {
          const items = recommend(a.task, Number(a.limit) || 20);
          value = { task: String(a.task || ''), catalogTotal: stats().total, returned: items.length, items };
        } else if (name === 'search_skills') {
          const limit = Math.min(100, Math.max(1, Number(a.limit) || 20));
          const offset = Math.max(0, Number(a.offset) || 0);
          const found = search({
            q: String(a.query || ''),
            category: String(a.category || ''),
            provider: String(a.provider || ''),
            tier: String(a.tier || ''),
            trending: Boolean(a.trendingOnly),
            sort: String(a.sort || 'featured'),
            limit,
            offset,
          });
          value = { query: String(a.query || ''), catalogTotal: stats().total, matched: found.total, returned: found.items.length, offset, limit, items: found.items };
        } else if (name === 'get_skill') {
          const s = getSkill(String(a.id || ''));
          if (!s) throw new Error('Skill not found');
          value = { ...s, cdnUrl: `${baseUrl}/cdn/skills/${encodeURIComponent(s.canonical_slug || s.name)}/SKILL.md`, content: await skillContent(s) };
        } else if (name === 'list_sources') {
          value = stats();
        } else if (name === 'catalog_status') {
          const s = stats();
          value = {
            serverName: 'deepskills-cloud',
            serverVersion: '2.3.0',
            transport: 'cloud-http',
            exposedTools: REMOTE_MCP_TOOLS.map(t => t.name),
            total: s.total,
            cachedLocally: s.cachedLocally,
            verifiedCount: s.verifiedCount,
            trendingCount: s.trendingCount,
            avgQuality: s.avgQuality,
            tiers: s.tiers,
            providers: s.providers,
            categories: s.categories,
            curation: s.curation,
            mcpEndpoint: `${baseUrl}/api/mcp`,
            cdn: {
              llmsTxt: `${baseUrl}/llms.txt`,
              microIndex: `${baseUrl}/cdn/index.txt`,
              catalogMap: `${baseUrl}/cdn/map.txt`,
              tierS: `${baseUrl}/cdn/tier-s.txt`,
              trending: `${baseUrl}/cdn/trending.txt`,
              skillTemplate: `${baseUrl}/cdn/skills/{name}/SKILL.md`,
            },
            note: 'Connected via cloud-http v2.3.0. Local stdio MCP Hub tools (hub_list_servers, hub_call_tool) require local stdio mode via Connect-DeepSkills.ps1.',
          };
        } else if (name === 'hub_route_task') {
          const task = String(a.task || '');
          const skills = recommend(task, Number(a.topSkills) || 5).map(s => ({
            id: s.id, name: s.name, provider: s.provider, category: s.category,
            qualityScore: s.quality_score, qualityTier: s.quality_tier, digest: s.digest,
          }));
          let registrySuggestions = [];
          if (a.includeRegistry !== false) {
            try {
              const q = (task.toLowerCase().match(/[a-z0-9]{3,}/g) || []).slice(0, 2).join(' ');
              if (q) registrySuggestions = ((await searchTools(q)).items || []).slice(0, 5);
            } catch {}
          }
          value = {
            transport: 'cloud-http',
            task,
            skills,
            hubTools: [],
            registrySuggestions,
            nextStep: 'Use pack_skills_for_task for skill instructions. To proxy local stdio MCPs (hub_call_tool), connect the local DeepSkills stdio server via Connect-DeepSkills.ps1.',
          };
        } else {
          throw new Error('Unknown tool');
        }
        result = { content: [{ type: 'text', text: JSON.stringify(value) }] };
      }
    } else {
      return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } };
    }
    return { jsonrpc: '2.0', id: msg.id, result };
  } catch (e) {
    return { jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: e.message } };
  }
}

export function generatePowerShellInstaller(baseUrl, { skill = '', trending = 0 } = {}) {
  const safeBase = baseUrl.replace(/'/g, "''");
  const cleanSkill = skill ? canonicalSlug(skill) : '';
  const cleanTrending = Math.min(50, Math.max(0, Number(trending) || 0));
  const banner = loadBannerText();

  const asciiEncodedBanner = banner.replaceAll('█', '#').replaceAll('░', '.');

  const bannerBlock = `$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$esc = [char]27
$vViolet = "$esc[38;2;161;138;255m"
$vStrong = "$esc[38;2;179;159;255m"
$vMuted  = "$esc[38;2;146;147;158m"
$vGreen  = "$esc[38;2;117;216;165m"
$vYellow = "$esc[38;2;226;190;132m"
$vReset  = "$esc[0m"
$cols = 100
try { if ($Host.UI.RawUI.WindowSize.Width -gt 0) { $cols = $Host.UI.RawUI.WindowSize.Width } } catch {}
$blk = [string][char]0x2588
$shd = [string][char]0x2591
$bannerText = (@'
${asciiEncodedBanner}
'@).Replace('#', $blk).Replace('.', $shd)
Write-Host ""
if ($cols -ge 96) {
  foreach ($line in ($bannerText -split "\`r?\`n")) { Write-Host "$vViolet$line$vReset" }
} else {
  Write-Host "$vViolet  +======================================+$vReset"
  Write-Host "$vStrong  |           DEEP SKILLS                |$vReset"
  Write-Host "$vViolet  +======================================+$vReset"
}
`;

  if (cleanSkill) {
    return `${bannerBlock}$base = '${safeBase}'
$skill = '${cleanSkill}'
$dest = Join-Path (Get-Location) ".agents\\skills\\$skill"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
$url = "$base/cdn/skills/$skill/SKILL.md"
Write-Host "$vStrong  CDN SKILL INSTALLER$vReset"
Write-Host "$vMuted  Downloading $skill from $url...$vReset"
Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile (Join-Path $dest 'SKILL.md')
Write-Host "$vGreen  + Installed $skill -> $dest\\SKILL.md$vReset"
Write-Host ""
`;
  }

  if (cleanTrending > 0) {
    return `${bannerBlock}$base = '${safeBase}'
$count = ${cleanTrending}
Write-Host "$vStrong  CDN TRENDING PACK INSTALLER (TOP $count)$vReset"
$data = Invoke-RestMethod -Uri "$base/api/skills/trending?limit=$count"
$installed = 0
foreach ($s in $data.items) {
  $slug = if ($s.canonical_slug) { $s.canonical_slug } else { ($s.name.ToLower() -replace '[^a-z0-9]+','-').Trim('-') }
  if (-not $slug) { continue }
  $dest = Join-Path (Get-Location) ".agents\\skills\\$slug"
  if (Test-Path (Join-Path $dest 'SKILL.md')) { continue }
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  try {
    Invoke-WebRequest -UseBasicParsing -Uri "$base/cdn/skills/$slug/SKILL.md" -OutFile (Join-Path $dest 'SKILL.md')
    $installed++
    Write-Host "$vGreen  + $slug$vReset"
  } catch {
    Write-Host "$vYellow  ! skipped $slug$vReset"
  }
}
Write-Host "$vGreen  Done: installed $installed trending skills into .agents\\skills$vReset"
Write-Host ""
`;
  }

  return `${bannerBlock}$base = '${safeBase}'
$mcpUrl = "$base/api/mcp"
Write-Host "$vStrong  CLOUD MCP + SKILL CDN SETUP$vReset"
Write-Host "$vMuted  Remote MCP : $mcpUrl$vReset"
Write-Host "$vMuted  Skill CDN  : $base/cdn/index.txt  |  $base/llms.txt$vReset"
Write-Host ""

function Strip-JsonComments([string]$raw) {
  $sb = New-Object System.Text.StringBuilder
  $inStr = $false; $escCh = $false; $i = 0; $len = $raw.Length
  while ($i -lt $len) {
    $ch = $raw[$i]
    if ($inStr) {
      [void]$sb.Append($ch)
      if ($escCh) { $escCh = $false }
      elseif ($ch -eq '\\') { $escCh = $true }
      elseif ($ch -eq '"') { $inStr = $false }
      $i++; continue
    }
    if ($ch -eq '"') { $inStr = $true; [void]$sb.Append($ch); $i++; continue }
    if ($ch -eq '/' -and ($i + 1) -lt $len -and $raw[$i + 1] -eq '/') {
      while ($i -lt $len -and $raw[$i] -ne "\`n") { $i++ }
      continue
    }
    if ($ch -eq '/' -and ($i + 1) -lt $len -and $raw[$i + 1] -eq '*') {
      $i += 2
      while (($i + 1) -lt $len -and -not ($raw[$i] -eq '*' -and $raw[$i + 1] -eq '/')) { $i++ }
      $i += 2; continue
    }
    [void]$sb.Append($ch); $i++
  }
  return ([regex]::Replace($sb.ToString(), ',\\s*([}\\]])', '$1')).Trim()
}

function Set-JsonMcp($filePath, $rootKey, $entry) {
  $dir = Split-Path -Parent $filePath
  if (-not (Test-Path $dir)) { return 'missing' }
  $obj = New-Object PSObject
  if (Test-Path $filePath) {
    $rawText = Get-Content -LiteralPath $filePath -Raw -Encoding UTF8
    if ($rawText -and $rawText.Trim().Length -gt 0) {
      try {
        $clean = Strip-JsonComments $rawText
        if ($clean.Length -gt 0) { $obj = $clean | ConvertFrom-Json }
      } catch {
        return 'unreadable'
      }
      if ($null -eq $obj -or -not ($obj -is [PSCustomObject])) { return 'unreadable' }
    }
  }
  $section = $obj.PSObject.Properties[$rootKey]
  if ($null -eq $section -or $null -eq $section.Value) {
    $sectionObj = New-Object PSObject
    $obj | Add-Member -MemberType NoteProperty -Name $rootKey -Value $sectionObj -Force
  } elseif (-not ($section.Value -is [PSCustomObject])) {
    return 'unreadable'
  } else {
    $sectionObj = $section.Value
  }
  $existing = $sectionObj.PSObject.Properties['deepskills']
  if ($null -ne $existing -and $null -ne $existing.Value) {
    $existingJson = $existing.Value | ConvertTo-Json -Compress -Depth 8
    $desiredJson = ([PSCustomObject]$entry) | ConvertTo-Json -Compress -Depth 8
    if ($existingJson -eq $desiredJson) { return 'already' }
  }
  if (Test-Path $filePath) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    Copy-Item -LiteralPath $filePath -Destination "$filePath.deepskills-$stamp.bak" -Force
  }
  $sectionObj | Add-Member -MemberType NoteProperty -Name 'deepskills' -Value ([PSCustomObject]$entry) -Force
  $jsonOut = $obj | ConvertTo-Json -Depth 16
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($filePath, $jsonOut + "\`n", $utf8NoBom)
  return 'connected'
}

$httpEntry   = [ordered]@{ url = $mcpUrl }
$vscodeEntry = [ordered]@{ type = 'http'; url = $mcpUrl }
$claudeCode  = [ordered]@{ type = 'http'; url = $mcpUrl }
$stdioBridge = [ordered]@{ command = 'npx'; args = @('-y', 'mcp-remote', $mcpUrl) }

$targets = [System.Collections.ArrayList]@()
[void]$targets.Add(@{ Name = 'Claude Code'; File = (Join-Path $HOME '.claude.json'); Key = 'mcpServers'; Entry = $claudeCode })
[void]$targets.Add(@{ Name = 'Claude Desktop'; File = (Join-Path $env:APPDATA 'Claude\\claude_desktop_config.json'); Key = 'mcpServers'; Entry = $stdioBridge })

# Also detect Microsoft Store Claude Desktop package installs
$pkgRoot = Join-Path $env:LOCALAPPDATA 'Packages'
if (Test-Path $pkgRoot) {
  Get-ChildItem -LiteralPath $pkgRoot -Directory -Filter 'Claude_*' -ErrorAction SilentlyContinue | ForEach-Object {
    $storeCfg = Join-Path $_.FullName 'LocalCache\\Roaming\\Claude\\claude_desktop_config.json'
    if (Test-Path (Split-Path -Parent $storeCfg)) {
      [void]$targets.Add(@{ Name = 'Claude Desktop (Store)'; File = $storeCfg; Key = 'mcpServers'; Entry = $stdioBridge })
    }
  }
}

[void]$targets.Add(@{ Name = 'Cursor'; File = (Join-Path $HOME '.cursor\\mcp.json'); Key = 'mcpServers'; Entry = $httpEntry })
[void]$targets.Add(@{ Name = 'VS Code'; File = (Join-Path $env:APPDATA 'Code\\User\\mcp.json'); Key = 'servers'; Entry = $vscodeEntry })
[void]$targets.Add(@{ Name = 'VS Code Insiders'; File = (Join-Path $env:APPDATA 'Code - Insiders\\User\\mcp.json'); Key = 'servers'; Entry = $vscodeEntry })
[void]$targets.Add(@{ Name = 'Gemini CLI'; File = (Join-Path $HOME '.gemini\\settings.json'); Key = 'mcpServers'; Entry = ([ordered]@{ httpUrl = $mcpUrl }) })
[void]$targets.Add(@{ Name = 'Windsurf'; File = (Join-Path $HOME '.codeium\\windsurf\\mcp_config.json'); Key = 'mcpServers'; Entry = ([ordered]@{ serverUrl = $mcpUrl }) })
[void]$targets.Add(@{ Name = 'Cline'; File = (Join-Path $HOME '.cline\\data\\settings\\cline_mcp_settings.json'); Key = 'mcpServers'; Entry = $httpEntry })

$connected = 0
$already = 0
$skipped = 0
foreach ($t in $targets) {
  $status = Set-JsonMcp $t.File $t.Key $t.Entry
  if ($status -eq 'connected') {
    Write-Host "$vGreen  + $($t.Name.PadRight(26))connected$vReset"
    $connected++
  } elseif ($status -eq 'already') {
    Write-Host "$vMuted  = $($t.Name.PadRight(26))already configured$vReset"
    $already++
  } elseif ($status -eq 'unreadable') {
    Write-Host "$vYellow  ! $($t.Name.PadRight(26))skipped (unreadable JSON: $($t.File))$vReset"
    $skipped++
  }
}

# Codex config.toml
$codexFile = Join-Path $HOME '.codex\\config.toml'
if (Test-Path (Split-Path -Parent $codexFile)) {
  $raw = if (Test-Path $codexFile) { Get-Content -LiteralPath $codexFile -Raw -Encoding UTF8 } else { '' }
  if ($raw -notmatch '\\[mcp_servers\\.deepskills\\]') {
    if (Test-Path $codexFile) { Copy-Item -LiteralPath $codexFile -Destination "$codexFile.deepskills.bak" -Force }
    Add-Content -LiteralPath $codexFile -Value "\`n[mcp_servers.deepskills]\`nurl = \`"$mcpUrl\`"\`n"
    Write-Host "$vGreen  + $('Codex'.PadRight(26))connected$vReset"
    $connected++
  } else {
    Write-Host "$vMuted  = $('Codex'.PadRight(26))already configured$vReset"
    $already++
  }
}

Write-Host ""
Write-Host "$vStrong  Summary  $vGreen$connected connected$vReset  /  $vMuted$already already configured$vReset  /  $vYellow$skipped skipped$vReset"
Write-Host "$vMuted  Install any skill from CDN: irm \`"$base/install.ps1?skill=frontend-design\`" | iex$vReset"
Write-Host "$vStrong  Restart affected AI apps to activate DeepSkills.$vReset"
Write-Host ""
`;
}

export function generateShellInstaller(baseUrl, { skill = '', trending = 0 } = {}) {
  const safeBase = baseUrl.replace(/'/g, '');
  const cleanSkill = skill ? canonicalSlug(skill) : '';
  const cleanTrending = Math.min(50, Math.max(0, Number(trending) || 0));
  const banner = loadBannerText();

  const shBanner = `#!/usr/bin/env sh
set -eu
printf '\\033[38;2;161;138;255m'
cat << 'DEEPSKILLS_BANNER'
${banner}
DEEPSKILLS_BANNER
printf '\\033[0m\\n'
`;

  if (cleanSkill) {
    return `${shBanner}BASE='${safeBase}'
SKILL='${cleanSkill}'
DEST=".agents/skills/$SKILL"
mkdir -p "$DEST"
echo "Installing $SKILL from DeepSkills CDN ($BASE/cdn/skills/$SKILL/SKILL.md)..."
curl -fsSL "$BASE/cdn/skills/$SKILL/SKILL.md" -o "$DEST/SKILL.md"
echo "Installed $SKILL -> $DEST/SKILL.md"
`;
  }

  if (cleanTrending > 0) {
    return `${shBanner}BASE='${safeBase}'
COUNT=${cleanTrending}
echo "Installing top $COUNT trending skills from DeepSkills CDN..."
node -e '
const base = process.argv[1], count = Number(process.argv[2]);
const fs = require("node:fs"), path = require("node:path");
(async () => {
  const r = await fetch(base + "/api/skills/trending?limit=" + count);
  const { items } = await r.json();
  let ok = 0;
  for (const s of items || []) {
    const slug = s.canonical_slug || s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const dir = path.join(".agents", "skills", slug);
    if (fs.existsSync(path.join(dir, "SKILL.md"))) continue;
    fs.mkdirSync(dir, { recursive: true });
    const f = await fetch(base + "/cdn/skills/" + encodeURIComponent(slug) + "/SKILL.md");
    if (f.ok) { fs.writeFileSync(path.join(dir, "SKILL.md"), await f.text()); ok++; console.log("  + " + slug); }
  }
  console.log("Installed " + ok + " trending skills into .agents/skills");
})();
' "$BASE" "$COUNT"
`;
  }

  return `${shBanner}BASE='${safeBase}'
MCP_URL="$BASE/api/mcp"
echo "  CLOUD MCP + SKILL CDN SETUP"
echo "  Remote MCP : $MCP_URL"
echo "  Skill CDN  : $BASE/cdn/index.txt  |  $BASE/llms.txt"
echo ""
node -e '
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const home = os.homedir(), mcpUrl = process.argv[1];
const targets = [
  { name: "Claude Code", file: path.join(home, ".claude.json"), key: "mcpServers", entry: { type: "http", url: mcpUrl } },
  { name: "Cursor", file: path.join(home, ".cursor", "mcp.json"), key: "mcpServers", entry: { url: mcpUrl } },
  { name: "Gemini CLI", file: path.join(home, ".gemini", "settings.json"), key: "mcpServers", entry: { httpUrl: mcpUrl } },
  { name: "Windsurf", file: path.join(home, ".codeium", "windsurf", "mcp_config.json"), key: "mcpServers", entry: { serverUrl: mcpUrl } },
  { name: "Claude Desktop (macOS)", file: path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json"), key: "mcpServers", entry: { command: "npx", args: ["-y", "mcp-remote", mcpUrl] } },
  { name: "VS Code (macOS)", file: path.join(home, "Library", "Application Support", "Code", "User", "mcp.json"), key: "servers", entry: { type: "http", url: mcpUrl } },
  { name: "VS Code (Linux)", file: path.join(home, ".config", "Code", "User", "mcp.json"), key: "servers", entry: { type: "http", url: mcpUrl } },
];
let connected = 0;
for (const t of targets) {
  if (!fs.existsSync(path.dirname(t.file))) continue;
  let obj = {};
  if (fs.existsSync(t.file)) {
    try { obj = JSON.parse(fs.readFileSync(t.file, "utf8")); } catch { continue; }
    fs.copyFileSync(t.file, t.file + ".deepskills.bak");
  }
  obj[t.key] = obj[t.key] || {};
  obj[t.key].deepskills = t.entry;
  fs.writeFileSync(t.file, JSON.stringify(obj, null, 2) + "\\n");
  console.log("  + Connected " + t.name);
  connected++;
}
console.log("\\nConnected " + connected + " AI app(s) to " + mcpUrl + ". Restart apps to activate.");
' "$MCP_URL"
`;
}

export function mountRemoteAndCdnRoutes(app, { hosted = false } = {}) {
  // Permissive CORS for CDN, AI agents, and remote MCP clients
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, Accept');
    res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  // Edge CDN cache helper (s-maxage for Vercel CDN + stale-while-revalidate)
  const setEdgeCache = (res, sMaxAge = 3600, swr = 86400) => {
    if (hosted) {
      res.setHeader('Cache-Control', `public, max-age=60, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`);
    }
  };

  // Remote Streamable HTTP MCP Server (/api/mcp and /mcp)
  const mcpGetHandler = (req, res) => {
    const base = resolveBaseUrl(req);
    const s = stats();
    setEdgeCache(res, 600, 3600);
    res.json({
      name: 'deepskills-cloud',
      version: '2.2.0',
      protocol: 'MCP Streamable HTTP (JSON-RPC 2.0)',
      endpoint: `${base}/api/mcp`,
      catalogTotal: s.total,
      providers: s.providers.length,
      tools: REMOTE_MCP_TOOLS.map(t => t.name),
      resources: REMOTE_MCP_RESOURCES.map(r => r.uri),
      installers: {
        windows: `irm ${base}/install.ps1 | iex`,
        unix: `curl -fsSL ${base}/install.sh | sh`,
      },
      cdn: {
        llmsTxt: `${base}/llms.txt`,
        microIndex: `${base}/cdn/index.txt`,
        catalogMap: `${base}/cdn/map.txt`,
        tierS: `${base}/cdn/tier-s.txt`,
        trending: `${base}/cdn/trending.txt`,
        catalogJson: `${base}/cdn/catalog.json`,
        skillRaw: `${base}/cdn/skills/{name}/SKILL.md`,
        skillDistilled: `${base}/cdn/skills/{name}/distilled.md`,
      },
    });
  };

  const mcpPostHandler = async (req, res) => {
    const base = resolveBaseUrl(req);
    const body = req.body;
    res.setHeader('Cache-Control', 'no-store');
    if (Array.isArray(body)) {
      const responses = (await Promise.all(body.map(m => dispatchMcpRpc(m, base)))).filter(Boolean);
      if (!responses.length) return res.status(202).end();
      return res.json(responses);
    }
    const response = await dispatchMcpRpc(body, base);
    if (!response) return res.status(202).end();
    res.json(response);
  };

  app.get('/api/mcp', mcpGetHandler);
  app.post('/api/mcp', mcpPostHandler);
  app.get('/mcp', mcpGetHandler);
  app.post('/mcp', mcpPostHandler);

  // Global Skill CDN endpoints
  app.get('/cdn/index.txt', (_req, res) => {
    setEdgeCache(res, 3600, 86400);
    res.type('text/plain; charset=utf-8').send(aiIndex({ format: 'micro' }).text);
  });
  app.get('/cdn/map.txt', (_req, res) => {
    setEdgeCache(res, 3600, 86400);
    res.type('text/plain; charset=utf-8').send(aiIndex({ format: 'catalog-map' }).text);
  });
  app.get('/cdn/tier-s.txt', (_req, res) => {
    setEdgeCache(res, 3600, 86400);
    res.type('text/plain; charset=utf-8').send(aiIndex({ format: 'micro', tier: 'S' }).text);
  });
  app.get('/cdn/trending.txt', (_req, res) => {
    setEdgeCache(res, 3600, 86400);
    res.type('text/plain; charset=utf-8').send(aiIndex({ format: 'compact', trendingOnly: true, limit: 200 }).text);
  });
  app.get('/cdn/stats.json', (_req, res) => {
    setEdgeCache(res, 3600, 86400);
    res.json(stats());
  });
  app.get('/cdn/catalog.json', (req, res) => {
    setEdgeCache(res, 3600, 86400);
    res.json(aiIndex({
      format: 'json',
      tier: String(req.query.tier || ''),
      provider: String(req.query.provider || ''),
      category: String(req.query.category || ''),
      limit: Number(req.query.limit) || 0,
    }));
  });
  app.get('/cdn/skills/:idOrName/SKILL.md', async (req, res) => {
    const skill = getSkill(req.params.idOrName);
    if (!skill) return res.status(404).type('text/plain').send('Skill not found');
    try {
      const content = await skillContent(skill);
      setEdgeCache(res, 86400, 604800);
      res.setHeader('Content-Disposition', `inline; filename="${skill.canonical_slug || skill.name}-SKILL.md"`);
      res.type('text/markdown; charset=utf-8').send(content);
    } catch {
      res.status(404).type('text/plain').send('Skill content unavailable');
    }
  });
  app.get('/cdn/skills/:idOrName/distilled.md', async (req, res) => {
    const skill = getSkill(req.params.idOrName);
    if (!skill) return res.status(404).type('text/plain').send('Skill not found');
    try {
      const content = await skillContent(skill);
      setEdgeCache(res, 86400, 604800);
      res.type('text/markdown; charset=utf-8').send(distillContent(content));
    } catch {
      res.status(404).type('text/plain').send('Skill content unavailable');
    }
  });

  // One-line remote installers (Windows PowerShell + macOS/Linux sh)
  const psHandler = (req, res) => {
    setEdgeCache(res, 600, 3600);
    res.type('text/plain; charset=utf-8').send(generatePowerShellInstaller(resolveBaseUrl(req), {
      skill: String(req.query.skill || ''),
      trending: Number(req.query.trending) || 0,
    }));
  };
  const shHandler = (req, res) => {
    setEdgeCache(res, 600, 3600);
    res.type('text/plain; charset=utf-8').send(generateShellInstaller(resolveBaseUrl(req), {
      skill: String(req.query.skill || ''),
      trending: Number(req.query.trending) || 0,
    }));
  };
  app.get('/install.ps1', psHandler);
  app.get('/api/install.ps1', psHandler);
  app.get('/install.sh', shHandler);
  app.get('/api/install.sh', shHandler);
}
