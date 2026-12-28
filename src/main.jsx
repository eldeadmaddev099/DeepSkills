import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Search, Layers3, Bookmark, PackageCheck, Library, ChevronRight, ArrowUpRight,
  ArrowRight, Command, Grid2X2, Box, RefreshCw, Download, X, FileText, Code2,
  Check, SlidersHorizontal, Folder, Terminal, CircleHelp, Cable, Copy, Flame,
  Zap, ShieldCheck, Sparkles, ChevronDown, LayoutList, LayoutGrid,
} from 'lucide-react';
import './style.css';
import { skillIcon } from './skillIcons.js';

const num = n => Number(n || 0).toLocaleString();
const compactNum = n => {
  const v = Number(n || 0);
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (v >= 1_000) return (v / 1_000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(v);
};

async function api(url, options) {
  const r = await fetch('/api' + url, options);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}
const post = (url, body) => api(url, {
  method: 'POST',
  ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
});

function Mark({ small = false }) {
  return <svg className={small ? 'mark small' : 'mark'} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <path d="M20 2 37 11.7 37 28.2 20 38 3 28.2 3 11.7 20 2Z" fill="#8e78ff"/>
    <path d="M20 7 32.6 14.1 20 21.3 7.4 14.1 20 7Z" fill="#c8bcff"/>
    <path d="M7.4 18.5 17.6 24.3 17.6 32.2 7.4 26.3 7.4 18.5Z" fill="#5d43d2"/>
    <path d="M32.6 18.5 22.4 24.3 22.4 32.2 32.6 26.3 32.6 18.5Z" fill="#382590"/>
  </svg>;
}

function Art() {
  return <svg className="hero-art" viewBox="0 0 360 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="edge" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#b4a2ff"/><stop offset="1" stopColor="#5943bc"/></linearGradient>
      <linearGradient id="fade"><stop stopColor="#191725"/><stop offset=".34" stopColor="#191725" stopOpacity="0"/></linearGradient>
    </defs>
    <g stroke="#7563ba" strokeWidth=".65" opacity=".34">
      {Array.from({ length: 22 }, (_, i) => <React.Fragment key={i}>
        <path d={`M${-90 + i * 23} 0 l260 150`}/><path d={`M${-90 + i * 23} 170 l260 -150`}/>
      </React.Fragment>)}
    </g>
    <g transform="translate(178 14)" stroke="url(#edge)" strokeWidth="1.2" strokeLinejoin="round">
      {[72, 48, 24, 0].map((y, i) => <g key={y} transform={`translate(0 ${y})`}>
        <g className={'hero-layer hero-layer-' + i}>
          <path d="M0 26 43 3 86 26 43 50Z" fill={i === 3 ? '#7960e5' : '#302557'}/>
          <path d="M0 26 43 50 43 62 0 38Z" fill="#3a2a72"/>
          <path d="M86 26 43 50 43 62 86 38Z" fill="#211a44"/>
          {i === 3 && <path d="M17 26 43 12 69 26 43 41Z" fill="none" stroke="#cabdff"/>}
        </g>
      </g>)}
    </g>
    <rect width="360" height="170" fill="url(#fade)"/>
  </svg>;
}

function Badge({ skill }) {
  const Icon = skillIcon(skill);
  const catClass = 'cat-' + (skill.category || 'general').split(/[\s&]+/)[0].toLowerCase();
  return <span className={'skill-icon ' + catClass}><Icon size={21} strokeWidth={1.65}/></span>;
}

function TierPill({ score, tier }) {
  const t = tier || (score >= 89 ? 'S' : score >= 80 ? 'A' : 'B');
  return <span className={'tier-pill tier-' + t.toLowerCase()} title={`Quality score ${score}/100`}>{t} · {score}</span>;
}

function handleCardSpotlight(e) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

function SkillCard({ skill, index, selected, providerColor, onSelect }) {
  const score = Math.max(0, Math.min(100, Number(skill.quality_score || 0)));
  const tierCode = (skill.quality_tier || (score >= 89 ? 'S' : score >= 80 ? 'A' : 'B')).toLowerCase();
  return <button
    className={`skill-row skill-card tier-card-${tierCode}${selected ? ' selected-row' : ''}`}
    style={{ '--i': Math.min(index, 12), '--prov': providerColor || '#a18aff', '--score': `${score}%` }}
    onMouseMove={handleCardSpotlight}
    onClick={onSelect}
  >
    <span className="card-accent-bar" aria-hidden="true"/>
    <Badge skill={skill}/>
    <div className="row-body">
      <div className="row-head">
        <div className="row-title">
          <span className="skill-name">{skill.name}</span>
          {!!skill.verified && <ShieldCheck size={14} className="verified-icon" title="Official verified provider"/>}
          {!!skill.favorite && <Bookmark size={13} className="fav-icon" fill="currentColor"/>}
        </div>
        <div className="row-badges">
          <TierPill score={score} tier={skill.quality_tier}/>
          {skill.installs >= 1000 && <span className="install-pill"><Flame size={11}/>{compactNum(skill.installs)}</span>}
        </div>
      </div>
      <p>{skill.description}</p>
      <div className="row-footer">
        <div className="row-meta">
          <span className="source-pill"><i style={{ background: providerColor || '#a18aff' }}/>{skill.provider || skill.source}</span>
          <span className="cat-tag">{skill.category}</span>
          {skill.token_estimate > 0 && <span className="tok-tag">~{compactNum(skill.token_estimate)} tok</span>}
        </div>
        <div className="quality-track" title={`Quality ${score}/100`} aria-hidden="true"><span className="quality-fill"/></div>
      </div>
    </div>
    <span className="row-arrow-wrap" aria-hidden="true"><ChevronRight className="row-arrow" size={16}/></span>
  </button>;
}

function SkeletonList({ layout }) {
  return <div className={'skill-list' + (layout === 'grid' ? ' skill-grid' : '')} aria-hidden="true">
    {Array.from({ length: 6 }, (_, i) => <div key={i} className="skill-skeleton" style={{ '--i': i }}>
      <div className="sk-icon"/>
      <div className="sk-body">
        <div className="sk-line sk-title"/>
        <div className="sk-line sk-desc"/>
        <div className="sk-line sk-meta"/>
      </div>
    </div>)}
  </div>;
}

function ResourceView({ kind, onSelect, selected, searchRef }) {
  const [q, setQ] = useState(''), [rows, setRows] = useState([]), [cursor, setCursor] = useState('');
  const [err, setErr] = useState(''), [loading, setLoading] = useState(false);
  useEffect(() => {
    let live = true;
    setRows([]); setCursor(''); setErr(''); setLoading(true);
    const timer = setTimeout(() => {
      api('/' + kind + '?' + new URLSearchParams({ q })).then(data => {
        if (!live) return;
        const list = kind === 'plugins' ? data : data.items;
        setRows(list); setCursor(data.nextCursor || ''); onSelect(list[0] || null);
      }).catch(e => { if (live) setErr(e.message); }).finally(() => { if (live) setLoading(false); });
    }, 200);
    return () => { live = false; clearTimeout(timer); };
  }, [kind, q]);
  async function more() {
    setLoading(true);
    try {
      const d = await api('/tools?' + new URLSearchParams({ q, cursor }));
      setRows(old => [...old, ...d.items]); setCursor(d.nextCursor || '');
    } catch (e) { setErr(e.message); } finally { setLoading(false); }
  }
  return <>
    <div className="searchbox"><Search size={19}/><input ref={searchRef} value={q} onChange={e => setQ(e.target.value)} placeholder={kind === 'plugins' ? 'Search plugin packages…' : 'Search the MCP registry…'}/></div>
    <div className="results-head"><div><h2>{kind === 'plugins' ? 'Plugin packages' : 'MCP servers'}</h2><span className="count">{rows.length}</span></div></div>
    {err && <div className="empty">{err}</div>}
    {!loading && !rows.length && !err && <div className="empty">No matching packages.</div>}
    <div className="skill-list">{rows.map((r, i) => <button className={'skill-row ' + ((selected?.id || selected?.name) === (r.id || r.name) ? 'selected-row' : '')} key={(r.id || r.name) + i} onClick={() => onSelect(r)}>
      <span className="skill-icon">{kind === 'plugins' ? <Box size={20}/> : <Terminal size={20}/>}</span>
      <div className="row-body"><div className="row-title">{r.title || r.name}</div><p>{r.description || 'No description provided.'}</p>
        <div className="row-meta">{kind === 'plugins' ? r.repo : 'MCP Registry'} {r.version && ' · ' + r.version}</div></div><ChevronRight className="row-arrow" size={16}/>
    </button>)}</div>
    {cursor && kind === 'tools' && <div className="pagination"><button disabled={loading} onClick={more}>Load more <ArrowRight size={14}/></button></div>}
  </>;
}

function ResourceInspector({ resource, kind, onSkill }) {
  const [plugin, setPlugin] = useState(null);
  useEffect(() => {
    let live = true; setPlugin(null);
    if (kind === 'plugins' && resource?.id) api('/plugins/' + resource.id).then(d => { if (live) setPlugin(d); }).catch(() => {});
    return () => { live = false; };
  }, [kind, resource]);
  if (!resource) return <div className="inspector-empty">Select a package to inspect it.</div>;
  const link = kind === 'plugins' ? `https://github.com/${resource.repo}/blob/${resource.revision}/${resource.file}` : resource.websiteUrl;
  return <><div className="detail-top"><span className="skill-icon">{kind === 'plugins' ? <Box size={20}/> : <Terminal size={20}/>}</span></div>
    <h2 className="detail-title">{resource.title || resource.name}</h2><p className="detail-desc">{resource.description}</p>
    <div className="detail-tags"><span>{kind === 'plugins' ? 'Plugin' : 'MCP server'}</span>{resource.version && <span>{resource.version}</span>}</div>
    {link && /^https:\/\//i.test(link) && <a className="primary" href={link} target="_blank" rel="noreferrer">View publisher source <ArrowUpRight size={15}/></a>}
    {kind === 'plugins' ? <><div className="detail-label">INCLUDED SKILLS</div>{plugin?.skills.map(s => <button className="repo-link included" key={s.id} onClick={() => onSkill(s)}><FileText size={14}/><span>{s.name}</span><ChevronRight size={14}/></button>)}
      <div className="detail-label">INSTALLATION</div><p className="detail-desc">Use the publisher’s plugin instructions to install the complete package in its supported host.</p></>
      : <><div className="detail-label">CONNECTIONS</div><pre className="preview">{JSON.stringify({ remotes: resource.remotes, packages: resource.packages }, null, 2) || 'No connection details provided.'}</pre></>}
  </>;
}

function AiFastReadModal({ stats, onClose, notify }) {
  const [format, setFormat] = useState('micro');
  const [tier, setTier] = useState('');
  const [indexData, setIndexData] = useState(null);
  const [task, setTask] = useState('');
  const [packData, setPackData] = useState(null);
  const [packing, setPacking] = useState(false);

  useEffect(() => {
    let live = true;
    const p = new URLSearchParams({ format, ...(tier ? { tier } : {}) });
    api('/ai/index?' + p).then(d => { if (live) setIndexData(d); }).catch(() => {});
    return () => { live = false; };
  }, [format, tier]);

  async function runPack(e) {
    e.preventDefault();
    if (!task.trim()) return;
    setPacking(true);
    try {
      const d = await post('/ai/pack', { task, topK: 5, indexCount: 15, mode: 'distilled' });
      setPackData(d);
    } catch (err) {
      notify(err.message);
    } finally {
      setPacking(false);
    }
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      notify(label + ' copied to clipboard');
    } catch {
      notify('Select and copy manually');
    }
  }

  const curation = stats?.curation || {};
  return <>
    <div className="setup-banner">
      <div className="setup-banner-icon"><Zap size={20}/></div>
      <div>
        <span>AI FAST-READ ENGINE</span>
        <h3>Read all {num(stats?.total)} skills in one call</h3>
        <p>Deduplicated, quality-scored, and cached locally for sub-5ms batch AI reading.</p>
      </div>
    </div>

    <div className="ai-kpi-grid">
      <div className="ai-kpi"><strong>{num(stats?.total)}</strong><span>Curated skills</span></div>
      <div className="ai-kpi"><strong>{num(stats?.cachedLocally)}</strong><span>Offline cached</span></div>
      <div className="ai-kpi"><strong>{num(curation.duplicatesRemoved || 0)}</strong><span>Dupes removed</span></div>
      <div className="ai-kpi"><strong>{num(curation.lowQualityRemoved || 0)}</strong><span>Low-Q filtered</span></div>
    </div>

    <div className="detail-label">ONE-SHOT TASK CONTEXT PACKER</div>
    <form className="pack-form" onSubmit={runPack}>
      <input value={task} onChange={e => setTask(e.target.value)} placeholder="e.g. Build a Next.js + Supabase dashboard with Stripe auth…"/>
      <button type="submit" className="primary" disabled={packing || !task.trim()}><Sparkles size={14}/> {packing ? 'Packing…' : 'Pack'}</button>
    </form>
    {packData && <div className="pack-result">
      <div className="pack-meta">
        <span>Loaded <b>{packData.loadedCount}</b> skills + <b>{packData.relatedCount}</b> related</span>
        <span>~{num(packData.estimatedTokens)} tokens · {packData.elapsedMs}ms</span>
        <button className="text-button" onClick={() => copyText(packData.pack, 'Task pack')}><Copy size={12}/> Copy pack</button>
      </div>
      <pre className="preview">{packData.pack.slice(0, 2600)}</pre>
    </div>}

    <div className="detail-label">FULL CATALOG INDEX ({indexData ? `${num(indexData.returned)} skills · ~${num(indexData.estimatedTokens)} tok · ${indexData.elapsedMs}ms` : 'loading…'})</div>
    <div className="ai-controls">
      <div className="pill-group">
        {[['micro', 'Micro (All)'], ['catalog-map', 'Map'], ['compact', 'Compact'], ['llms', 'llms.txt']].map(([f, label]) => <button key={f} className={format === f ? 'chip selected' : 'chip'} onClick={() => setFormat(f)}>{label}</button>)}
      </div>
      <div className="pill-group">
        {[['', 'All'], ['S', 'Tier S'], ['A', 'Tier A']].map(([v, label]) => <button key={label} className={tier === v ? 'chip selected' : 'chip'} onClick={() => setTier(v)}>{label}</button>)}
      </div>
    </div>
    <div className="detail-label">GLOBAL CDN & REMOTE MCP ENDPOINTS</div>
    <div className="cdn-links">
      <a className="secondary-btn" href="/api/mcp" target="_blank" rel="noreferrer">Remote MCP (/api/mcp) <ArrowUpRight size={13}/></a>
      <a className="secondary-btn" href="/cdn/index.txt" target="_blank" rel="noreferrer">/cdn/index.txt <ArrowUpRight size={13}/></a>
      <a className="secondary-btn" href="/cdn/tier-s.txt" target="_blank" rel="noreferrer">/cdn/tier-s.txt <ArrowUpRight size={13}/></a>
      <a className="secondary-btn" href="/cdn/map.txt" target="_blank" rel="noreferrer">/cdn/map.txt <ArrowUpRight size={13}/></a>
      <a className="secondary-btn" href="/llms.txt" target="_blank" rel="noreferrer">/llms.txt <ArrowUpRight size={13}/></a>
    </div>
    {indexData?.text && <>
      <pre className="preview">{indexData.text.slice(0, 2200)}</pre>
      <div className="dialog-actions">
        <button className="secondary-btn" onClick={() => copyText(`${window.location.origin}/api/mcp`, 'Remote MCP URL')}><Copy size={13}/> Copy MCP URL</button>
        <button className="primary" onClick={() => copyText(indexData.text, 'Full AI index')}><Copy size={14}/> Copy full index</button>
      </div>
    </>}
  </>;
}

function App() {
  const [stats, setStats] = useState(null), [view, setView] = useState('library');
  const [query, setQuery] = useState(''), [category, setCategory] = useState('');
  const [provider, setProvider] = useState(''), [tier, setTier] = useState(''), [sort, setSort] = useState('featured');
  const [verifiedOnly, setVerifiedOnly] = useState(false), [showAllProviders, setShowAllProviders] = useState(false);
  const [layout, setLayout] = useState('list');
  const [items, setItems] = useState([]), [total, setTotal] = useState(0), [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null), [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [modal, setModal] = useState(''), [tab, setTab] = useState('overview'), [refresh, setRefresh] = useState(0);
  const [collections, setCollections] = useState([]), [resource, setResource] = useState(null);
  const [batchInstalling, setBatchInstalling] = useState(false);
  const resourceView = view === 'plugins' || view === 'tools';
  const searchRef = useRef(null);
  const previousSyncing = useRef(false);

  const notify = message => { setNotice(message); };
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 4200); return () => clearTimeout(t); }, [notice]);
  useEffect(() => {
    const handler = e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'Escape') { setModal(''); searchRef.current?.blur(); }
    };
    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);
  }, []);
  useEffect(() => {
    let live = true;
    const load = () => api('/stats').then(s => { if (live) setStats(s); }).catch(e => { if (live) setError(e.message); });
    load(); const t = setInterval(load, 8000); return () => { live = false; clearInterval(t); };
  }, [refresh]);
  useEffect(() => {
    const syncing = !!stats?.syncing?.length;
    if (previousSyncing.current && !syncing) setRefresh(x => x + 1);
    previousSyncing.current = syncing;
  }, [stats]);
  useEffect(() => { setPage(0); }, [query, category, provider, tier, sort, verifiedOnly, view]);
  useEffect(() => {
    if (view === 'collections') api('/collections').then(setCollections).catch(e => setError(e.message));
  }, [view, refresh]);
  useEffect(() => {
    let live = true;
    if (view === 'collections' || view === 'plugins' || view === 'tools') { setItems([]); setSelected(null); setResource(null); setLoading(false); return; }
    const timer = setTimeout(async () => {
      setLoading(true); setError('');
      try {
        let data;
        if (view === 'installed') {
          const all = await api('/installed');
          const filtered = all.filter(s => (!query || (s.name + ' ' + s.description).toLowerCase().includes(query.toLowerCase())) && (!category || s.category === category) && (!provider || s.provider === provider));
          data = { items: filtered.slice(page * 30, page * 30 + 30), total: filtered.length };
        } else {
          const p = new URLSearchParams({
            q: query,
            category,
            provider,
            tier,
            sort: view === 'trending' ? 'trending' : sort,
            trending: view === 'trending' ? '1' : '0',
            verified: verifiedOnly ? '1' : '0',
            favorites: view === 'saved' ? '1' : '0',
            offset: String(page * 30),
            limit: '30',
          });
          data = await api('/skills?' + p);
        }
        if (!live) return;
        setItems(data.items); setTotal(data.total);
        setSelected(old => data.items.some(s => s.id === old) ? old : data.items[0]?.id || null);
      } catch (e) { if (live) setError(e.message); }
      finally { if (live) setLoading(false); }
    }, 150);
    return () => { live = false; clearTimeout(timer); };
  }, [query, category, provider, tier, sort, verifiedOnly, view, page, refresh]);

  useEffect(() => {
    let live = true; setDetail(null); setTab('overview');
    if (selected) api('/skills/' + selected).then(d => { if (live) setDetail(d); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [selected, refresh]);

  function navigate(v) {
    setView(v); setCategory(''); setProvider(''); setQuery(''); setTier(''); setVerifiedOnly(false);
    if (v === 'trending') setSort('trending');
    else setSort('featured');
  }
  async function favorite(id) {
    try { const r = await post('/skills/' + id + '/favorite'); notify(r.favorite ? 'Saved to your collection' : 'Removed from saved skills'); setRefresh(x => x + 1); }
    catch (e) { notify(e.message); }
  }
  async function copyQuick(text, label) {
    try { await navigator.clipboard.writeText(text); notify(label + ' copied'); }
    catch { notify('Select and copy manually'); }
  }
  async function install() {
    try {
      const r = await post('/skills/' + selected + '/install');
      if (r.hosted && r.commandWindows) {
        await copyQuick(r.commandWindows, 'CDN install command');
        setModal('');
      } else {
        setModal(''); notify('Installed to ' + r.target); setRefresh(x => x + 1);
      }
    } catch (e) { notify(e.message); }
  }
  async function installTrendingPack() {
    setBatchInstalling(true);
    try {
      const r = await post('/skills/install-batch', { trendingCount: 15 });
      if (r.hosted && r.commandWindows) {
        await copyQuick(r.commandWindows, 'Top-15 trending CDN command');
      } else {
        notify(`Installed ${r.installed.length} trending skills (${r.skipped.length} already installed)`);
        setRefresh(x => x + 1);
      }
    } catch (e) {
      notify(e.message);
    } finally {
      setBatchInstalling(false);
    }
  }
  async function copyDistilled(skill) {
    try {
      const batch = await post('/ai/batch', { ids: [skill.id], mode: 'distilled' });
      await navigator.clipboard.writeText(batch.bundle || detail?.content || '');
      notify(`Copied distilled AI instructions (~${num(batch.estimatedTokens)} tokens)`);
    } catch {
      notify('Could not copy to clipboard');
    }
  }
  async function sync(id) {
    try { await post('/sources/' + id + '/sync'); notify('Source sync started'); setRefresh(x => x + 1); }
    catch (e) { notify(e.message); }
  }

  const current = items.find(s => s.id === selected);
  const origin = typeof window !== 'undefined' ? window.location.origin : (stats?.baseUrl || '');
  const isHosted = Boolean(stats?.hosted);
  const detailSlug = detail?.canonical_slug || detail?.name || '';
  const detailCdnUrl = detailSlug ? `${origin}/cdn/skills/${encodeURIComponent(detailSlug)}/SKILL.md` : '';
  const detailWinCmd = detailSlug ? `irm "${origin}/install.ps1?skill=${encodeURIComponent(detailSlug)}" | iex` : '';
  const detailUnixCmd = detailSlug ? `curl -fsSL "${origin}/install.sh?skill=${encodeURIComponent(detailSlug)}" | sh` : '';
  const providers = stats?.providers || [];
  const visibleProviders = showAllProviders ? providers : providers.slice(0, 14);
  const detailProvider = providers.find(p => p.name === detail?.provider);
  const nav = (v, Icon, label, count) => <button aria-label={label} title={label} className={'nav-item ' + (view === v ? 'active' : '')} onClick={() => navigate(v)}>
    <span className="nav-icon"><Icon size={17} strokeWidth={1.8}/></span><span>{label}</span>{count != null && <em>{num(count)}</em>}</button>;

  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><Mark/><div><strong>DeepSkills</strong><span>WORKSPACE</span></div></div>
      <div className="side-section"><div className="section-label">WORKSPACE</div>
        {nav('library', Library, 'Skill library', stats?.total)}
        {nav('trending', Flame, 'Trending', stats?.trendingCount)}
        {nav('installed', PackageCheck, 'Installed')}
        {nav('saved', Bookmark, 'Saved', stats?.favorites)}
        {nav('collections', Grid2X2, 'Skillsets')}
        {nav('plugins', Box, 'Plugins')}
        {nav('tools', Terminal, 'MCP tools')}
      </div>
      <div className="side-section sources">
        <div className="section-label">PROVIDERS ({providers.length}) <button title="Manage sources" onClick={() => setModal('sources')}><SlidersHorizontal size={14}/></button></div>
        {visibleProviders.map(p => <button key={p.name} title={`${p.name} (${p.count} skills · avg Q:${p.avgQuality})`} aria-label={'Filter by ' + p.name} className={'source-item ' + (provider === p.name ? 'chosen' : '')} onClick={() => { setView('library'); setProvider(provider === p.name ? '' : p.name); setCategory(''); setQuery(''); }}>
          <i style={{ background: p.color }}/><span>{p.name}</span><em>{num(p.count)}</em></button>)}
        {providers.length > 14 && <button className="source-item more-providers" onClick={() => setShowAllProviders(x => !x)}>
          <ChevronDown size={13} className={showAllProviders ? 'rot' : ''}/><span>{showAllProviders ? 'Show fewer' : `All ${providers.length} providers`}</span>
        </button>}
      </div>
    </aside>

    <div className="shell">
      <header className="topbar">
        <div className="breadcrumb"><Layers3 size={16}/><span className="compact-brand">DeepSkills</span><span className="workspace-crumb">Workspace</span><ChevronRight size={14}/><b>{{ library: 'Library', trending: 'Trending', saved: 'Saved', collections: 'Skillsets', installed: 'Installed', plugins: 'Plugins', tools: 'MCP tools' }[view]}</b></div>
        <div className="top-actions">
          <button className="ai-button" aria-label="AI Fast Read" title="Read all skills at once for AI models" onClick={() => setModal('ai')}><Zap size={14}/> <span>AI Fast Read</span></button>
          <button className="connect-button" aria-label="Connect agents" title="Connect agents" onClick={() => setModal('connect')}><Cable size={15}/> <span>Connect agents</span></button>
          <button className="icon-button" title="About DeepSkills" onClick={() => setModal('about')}><CircleHelp size={18}/></button>
        </div>
      </header>

      <div className="workspace">
        <main className="main">
          <section className="hero"><Art/><div className="hero-content">
            <div className="eyebrow"><span/> DEEPSKILLS CURATED INDEX</div>
            <h1>{{ library: 'Skill library', trending: 'Trending skills', saved: 'Saved skills', collections: 'Skillsets', installed: 'Installed skills', plugins: 'Plugin catalog', tools: 'MCP tools' }[view]}</h1>
            <p>{{
              library: 'High-quality, deduplicated skills across Claude and every major AI provider — cached offline for instant batch AI reading.',
              trending: 'Most installed, highest-quality skills across official providers and top open-source frameworks.',
              saved: 'Your bookmarked capabilities, ready to revisit.',
              collections: 'Curated collections for common engineering workflows.',
              installed: 'Skills added to your configured workspace.',
              plugins: 'Explore packaged workflows from indexed publishers.',
              tools: 'Explore tool servers in the public MCP registry.',
            }[view]}</p>
            {(view === 'library' || view === 'trending') && stats && <div className="hero-pills">
              <span><ShieldCheck size={12}/> {num(stats.verifiedCount)} verified</span>
              <span><Sparkles size={12}/> {num(stats.tiers?.S || 0)} Tier S</span>
              <span><Zap size={12}/> {num(stats.providers?.length || 0)} providers</span>
              {stats.curation?.duplicatesRemoved > 0 && <span>{num(stats.curation.duplicatesRemoved)} dupes purged</span>}
            </div>}
          </div></section>

          {resourceView ? <ResourceView kind={view} selected={resource} onSelect={setResource} searchRef={searchRef}/> : view === 'collections' ? <div className="collection-grid">{collections.map(c => <article className="collection-card" key={c.id}>
            <Badge skill={c}/><h2>{c.name}</h2><p>{c.description}</p>
            {c.skills.length ? c.skills.map(s => <button key={s.id} onClick={() => { navigate('library'); setQuery(s.name); setSelected(s.id); }}><FileText size={14}/><span>{s.name}</span><ArrowRight size={14}/></button>) : <small>Sync sources to populate this collection.</small>}
          </article>)}</div> : <>
          <div className="searchbox"><Search size={19}/><input ref={searchRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search skills, providers, workflows, or tools…"/>
            {query ? <button onClick={() => setQuery('')} title="Clear search"><X size={16}/></button> : <kbd><Command size={12}/> K</kbd>}</div>

          <div className="filters">
            <button className={!category ? 'chip selected' : 'chip'} onClick={() => setCategory('')}><Grid2X2 size={14}/> All</button>
            {(stats?.categories || []).map(c => <button key={c.name} className={'chip ' + (category === c.name ? 'selected' : '')} onClick={() => setCategory(c.name)}>{c.name}</button>)}
          </div>

          <div className="results-head">
            <div>
              <h2>{provider || (view === 'trending' ? 'Trending' : view === 'installed' ? 'Installed' : 'Skills')}</h2>
              <span className="count">{num(total)}</span>
              {provider && <button className="text-button" onClick={() => setProvider('')}>Clear <X size={13}/></button>}
            </div>
            <div className="head-controls">
              {view === 'installed' ? (
                <button className="mini-primary" disabled={batchInstalling} onClick={installTrendingPack}><Download size={13}/> {batchInstalling ? 'Installing…' : 'Install top 15 trending'}</button>
              ) : (
                <>
                  <button className={'mini-chip ' + (tier === 'S' ? 'selected' : '')} onClick={() => setTier(tier === 'S' ? '' : 'S')}>Tier S</button>
                  <button className={'mini-chip ' + (verifiedOnly ? 'selected' : '')} onClick={() => setVerifiedOnly(v => !v)}>Official</button>
                  {!query && view !== 'trending' && <select className="sort-select" aria-label="Sort skills" value={sort} onChange={e => setSort(e.target.value)}>
                    <option value="featured">Top Quality</option>
                    <option value="trending">Most Trending</option>
                    <option value="name">A – Z</option>
                  </select>}
                  <div className="layout-toggle" role="group" aria-label="Card layout">
                    <button className={layout === 'list' ? 'on' : ''} title="List cards" aria-label="List view" onClick={() => setLayout('list')}><LayoutList size={13}/></button>
                    <button className={layout === 'grid' ? 'on' : ''} title="Grid cards" aria-label="Grid view" onClick={() => setLayout('grid')}><LayoutGrid size={13}/></button>
                  </div>
                </>
              )}
            </div>
          </div>

          {error && <div className="empty">{error} <button onClick={() => setRefresh(x => x + 1)}>Retry</button></div>}
          {!loading && !items.length && !error && <div className="empty">
            <Search size={24}/>
            <strong>{view === 'installed' ? 'No workspace skills installed yet' : 'No skills found'}</strong>
            <span>{view === 'installed' ? 'Install any skill from the inspector, or install the top 15 trending skills at once.' : 'Try clearing a filter or searching another topic.'}</span>
            {view === 'installed'
              ? <button className="primary" disabled={batchInstalling} onClick={installTrendingPack}><Download size={14}/> {batchInstalling ? 'Installing…' : 'Install top 15 trending'}</button>
              : <button onClick={() => { setQuery(''); setCategory(''); setProvider(''); setTier(''); setVerifiedOnly(false); }}>Reset filters</button>}
          </div>}

          {loading && !items.length ? <SkeletonList layout={layout}/> : <div key={`${view}-${category}-${provider}-${tier}-${sort}-${verifiedOnly}-${page}-${layout}`} className={'skill-list' + (layout === 'grid' ? ' skill-grid' : '')}>
            {items.map((s, idx) => <SkillCard
              key={s.id}
              skill={s}
              index={idx}
              selected={selected === s.id}
              providerColor={providers.find(p => p.name === s.provider)?.color || '#a18aff'}
              onSelect={() => setSelected(s.id)}
            />)}
          </div>}
          {total > 30 && <div className="pagination"><button disabled={!page} onClick={() => setPage(p => p - 1)}>Previous</button><span>{page + 1} / {Math.ceil(total / 30)}</span><button disabled={(page + 1) * 30 >= total} onClick={() => setPage(p => p + 1)}>Next <ArrowRight size={14}/></button></div>}
          </>}
        </main>

        <aside className="inspector">
          <div className="inspector-bar"><span><Layers3 size={15}/> INSPECTOR</span><span className="inspector-dot"/></div>
          {resourceView ? <ResourceInspector resource={resource} kind={view} onSkill={s => { navigate('library'); setQuery(s.name); setSelected(s.id); }}/> : detail && current ? <div key={detail.id} className="inspector-detail">
            <div className="detail-top"><Badge skill={detail}/><div className="detail-actions">
              <button className="icon-button" title="Copy distilled instructions for AI" onClick={() => copyDistilled(detail)}><Copy size={16}/></button>
              <button className={'icon-button ' + (current.favorite ? 'lit' : '')} title="Toggle saved skill" onClick={() => favorite(selected)}><Bookmark size={17} fill={current.favorite ? 'currentColor' : 'none'}/></button>
            </div></div>
            <h2 className="detail-title">{detail.name}</h2>
            <p className="detail-desc">{detail.description}</p>
            <div className="detail-tags">
              <TierPill score={detail.quality_score} tier={detail.quality_tier}/>
              {!!detail.verified && <span className="verified-tag"><ShieldCheck size={12}/> Official</span>}
              <span>{detail.category}</span>
              <span><i style={{ background: detailProvider?.color || '#a18aff' }}/>{detail.provider || detail.source}</span>
              {detail.installs >= 100 && <span><Flame size={11}/> {compactNum(detail.installs)} installs</span>}
              {detail.token_estimate > 0 && <span>~{num(detail.token_estimate)} tok</span>}
            </div>
            <button className="primary" onClick={() => setModal('install')}><Download size={16}/> Install skill</button>
            <div className="detail-tabs">
              <button className={tab === 'overview' ? 'on' : ''} onClick={() => setTab('overview')}>Overview</button>
              <button className={tab === 'file' ? 'on' : ''} onClick={() => setTab('file')}>SKILL.md</button>
            </div>
            {tab === 'overview' ? <>
              <div className="detail-label">SOURCE</div>
              <a className="repo-link" href={`https://github.com/${detail.repo}/blob/${detail.revision}/${detail.file}`} target="_blank" rel="noreferrer"><Code2 size={16}/><span>{detail.repo}</span><ArrowUpRight size={14}/></a>
              <div className="detail-label">REVISION</div>
              <div className="revision"><span className="mono">{detail.revision.slice(0, 12)}</span><Check size={14}/>{detail.has_content ? <span className="offline-pill">Offline cached</span> : null}</div>
              <div className="detail-label">LOCATION</div>
              <div className="location"><Folder size={15}/><span>{detail.file}</span></div>
              <div className="detail-label">WORKFLOW PREVIEW</div>
              <pre className="preview">{detail.content.replace(/^---[\s\S]*?\n---\s*/, '').slice(0, 1400)}</pre>
            </> : <pre className="preview full">{detail.content}</pre>}
          </div> : <div className="inspector-empty"><FileText size={22}/> Select a skill to inspect its details.</div>}
        </aside>
      </div>
    </div>

    {notice && <div className="toast" role="status"><Check size={16}/>{notice}<button onClick={() => setNotice('')}><X size={14}/></button></div>}
    {modal && <div className="overlay" onMouseDown={() => setModal('')}><div className={'dialog ' + ((modal === 'ai' || modal === 'connect' || modal === 'install') ? 'dialog-wide' : '')} role="dialog" aria-modal="true" onMouseDown={e => e.stopPropagation()}>
      <div className="dialog-head">
        <h2>{modal === 'install' ? 'Install skill' : modal === 'sources' ? 'Official sources' : modal === 'connect' ? 'Connect AI agents' : modal === 'ai' ? 'AI Fast-Read Engine' : 'About DeepSkills'}</h2>
        <button className="icon-button" onClick={() => setModal('')}><X size={18}/></button>
      </div>
      {modal === 'ai' ? <AiFastReadModal stats={stats} onClose={() => setModal('')} notify={notify}/>
      : modal === 'install' ? <>
        {!isHosted && <><p>Install <b>{detail?.name}</b> directly into this local workspace’s <code>.agents/skills</code> folder:</p><div className="path-box">{stats?.workspace}</div></>}
        <div className="detail-label">ONE-LINE CDN INSTALL (ANY PROJECT · WINDOWS POWERSHELL)</div>
        <div className="path-box setup-command">{detailWinCmd}</div>
        <div className="detail-label">ONE-LINE CDN INSTALL (MACOS / LINUX)</div>
        <div className="path-box setup-command">{detailUnixCmd}</div>
        <div className="detail-label">DIRECT SKILL CDN URL</div>
        <div className="path-box setup-command">{detailCdnUrl}</div>
        <div className="dialog-actions">
          <a className="secondary-btn" href={detailCdnUrl} download={`${detailSlug}-SKILL.md`} target="_blank" rel="noreferrer"><FileText size={14}/> Open / Download SKILL.md</a>
          <button className="secondary-btn" onClick={() => copyQuick(detailWinCmd, 'Windows install command')}><Copy size={14}/> Copy PS command</button>
          {!isHosted && <button className="primary" onClick={install}><Download size={15}/> Install locally</button>}
          {isHosted && <button className="primary" onClick={() => copyQuick(detailUnixCmd, 'Unix install command')}><Copy size={14}/> Copy curl command</button>}
        </div>
      </>
      : modal === 'sources' ? <><p>Refresh any configured official source to re-score, deduplicate, and cache its latest skills.</p><div className="source-manager">{(stats?.sources || []).map(s => <div key={s.id}><i style={{ background: s.color }}/><span><b>{s.label}</b><small>{s.error || (s.synced ? `${num(s.count)} skills · Synced ${new Date(s.synced).toLocaleDateString()}` : `${num(s.count)} skills`)}</small></span><button disabled={stats.syncing.includes(s.id)} onClick={() => sync(s.id)}><RefreshCw size={14}/>{stats.syncing.includes(s.id) ? 'Syncing' : 'Sync'}</button></div>)}</div></>
      : modal === 'connect' ? <>
        <div className="setup-banner"><div className="setup-banner-icon"><Cable size={20}/></div><div><span>{isHosted ? 'CLOUD REMOTE MCP + SKILL CDN' : 'UNIVERSAL MCP + SKILLS HUB'}</span><h3>Connect DeepSkills once</h3><p>{isHosted ? `Zero-clone hosted MCP & Global CDN for all ${num(stats?.total)} curated skills.` : `Connects all ${num(stats?.total)} curated skills and auto-imports your local MCP servers into one unified hub.`}</p></div></div>
        <div className="setup-step"><span>01</span><div><b>{isHosted ? 'One-line Cloud Installer (Windows PowerShell)' : 'Local Unified Hub Installer (Windows PowerShell)'}</b><small>{isHosted ? 'Connects all detected AI apps directly to this hosted Vercel MCP server.' : 'Connects all detected AI apps and auto-imports existing MCP servers.'}</small></div></div>
        <div className="path-box setup-command">{isHosted ? `irm ${origin}/install.ps1 | iex` : (stats?.setupCommand || `irm ${origin}/install.ps1 | iex`)}</div>
        <div className="dialog-actions">
          <button className="primary" onClick={() => copyQuick(isHosted ? `irm ${origin}/install.ps1 | iex` : (stats?.setupCommand || ''), 'PowerShell command')}><Copy size={15}/> Copy PowerShell</button>
          <button className="secondary-btn" onClick={() => copyQuick(`curl -fsSL ${origin}/install.sh | sh`, 'macOS/Linux command')}><Copy size={14}/> Copy macOS/Linux</button>
        </div>
        <div className="setup-step"><span>02</span><div><b>Direct Remote MCP URL (Streamable HTTP)</b><small>Paste directly into Claude Code, Cursor, VS Code, Codex, Windsurf, Cline, or web MCP connectors.</small></div></div>
        <div className="path-box setup-command">{`${origin}/api/mcp`}</div>
        <div className="dialog-actions">
          <button className="secondary-btn" onClick={() => copyQuick(`${origin}/api/mcp`, 'Remote MCP URL')}><Copy size={14}/> Copy MCP URL</button>
          <a className="secondary-btn" href="/api/mcp" target="_blank" rel="noreferrer">Inspect MCP Card <ArrowUpRight size={13}/></a>
        </div>
        <div className="host-grid" aria-label="Supported AI applications">
          {['Claude Desktop', 'Claude Code', 'Codex', 'Cursor', 'VS Code', 'VS Code Insiders', 'Gemini CLI', 'Cline', 'Windsurf', 'OpenCode'].map(name => <span key={name}><Check size={12}/>{name}</span>)}
        </div>
        <p className="setup-note">Skill CDN: <code>/llms.txt</code> · <code>/cdn/index.txt</code> · <code>/cdn/tier-s.txt</code> · <code>/cdn/skills/&#123;name&#125;/SKILL.md</code></p>
      </> : <><Mark/><p>DeepSkills is a high-quality, deduplicated AI agent skill catalog, global skill CDN, and Unified MCP server across Claude and every major provider. Every skill is quality-scored, stripped of duplicates and low-quality stubs, and served in milliseconds.</p><p>Use Ctrl+K to search, click <b>AI Fast Read</b> to pack context or open CDN endpoints, or click <b>Connect agents</b> for one-line cloud/local MCP setup.</p></>}
    </div></div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
