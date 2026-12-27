import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Search, Layers3, Bookmark, PackageCheck, Library, ChevronDown, ChevronRight, ArrowUpRight, ArrowRight, Command, Grid2X2, Box, RefreshCw, Download, X, FileText, Sparkles, Code2, Database, Palette, BookOpen, BriefcaseBusiness, Gamepad2, Cpu, PenLine, Check, PanelRightClose, SlidersHorizontal, Folder, Terminal, CircleHelp, Cable, Copy } from 'lucide-react';
import './style.css';
import { skillIcon } from './skillIcons.js';

const icons = { Design: Palette, Documents: FileText, Data: Database, 'AI & ML': Cpu, 'Games & 3D': Gamepad2, Business: BriefcaseBusiness, Research: BookOpen, Development: Code2, Writing: PenLine, General: Box };
const num = n => Number(n || 0).toLocaleString();
async function api(url, options) {
  const r = await fetch('/api' + url, options);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}
const post = url => api(url, { method: 'POST' });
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
      {Array.from({length: 22}, (_, i) => <React.Fragment key={i}>
        <path d={`M${-90+i*23} 0 l260 150`}/><path d={`M${-90+i*23} 170 l260 -150`}/>
      </React.Fragment>)}
    </g>
    <g transform="translate(178 14)" stroke="url(#edge)" strokeWidth="1.2" strokeLinejoin="round">
      {[72,48,24,0].map((y,i) => <g key={y} transform={`translate(0 ${y})`}>
        <path d="M0 26 43 3 86 26 43 50Z" fill={i === 3 ? '#7960e5' : '#302557'}/>
        <path d="M0 26 43 50 43 62 0 38Z" fill="#3a2a72"/>
        <path d="M86 26 43 50 43 62 86 38Z" fill="#211a44"/>
        {i === 3 && <path d="M17 26 43 12 69 26 43 41Z" fill="none" stroke="#cabdff"/>}
      </g>)}
    </g>
    <rect width="360" height="170" fill="url(#fade)"/>
  </svg>;
}
function Badge({ skill, sources }) {
  const Icon = skillIcon(skill);
  return <span className={'skill-icon cat-' + skill.category?.split(' ')[0].toLowerCase()}><Icon size={21} strokeWidth={1.65}/></span>;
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
function App() {
  const [stats, setStats] = useState(null), [view, setView] = useState('library');
  const [query, setQuery] = useState(''), [category, setCategory] = useState(''), [source, setSource] = useState('');
  const [items, setItems] = useState([]), [total, setTotal] = useState(0), [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null), [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [modal, setModal] = useState(''), [tab, setTab] = useState('overview'), [refresh, setRefresh] = useState(0);
  const [collections, setCollections] = useState([]);
  const [resource, setResource] = useState(null);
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
    load(); const t = setInterval(load, 5000); return () => { live = false; clearInterval(t); };
  }, [refresh]);
  useEffect(() => {
    const syncing = !!stats?.syncing.length;
    if (previousSyncing.current && !syncing) setRefresh(x => x + 1);
    previousSyncing.current = syncing;
  }, [stats]);
  useEffect(() => { setPage(0); }, [query, category, source, view]);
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
          const filtered = all.filter(s => (!query || (s.name + ' ' + s.description).toLowerCase().includes(query.toLowerCase())) && (!category || s.category === category) && (!source || s.source === source));
          data = { items: filtered.slice(page*30, page*30+30), total: filtered.length };
        } else {
          const p = new URLSearchParams({ q: query, category, source, favorites: view === 'saved' ? '1' : '0', offset: String(page*30), limit: '30' });
          data = await api('/skills?' + p);
        }
        if (!live) return;
        setItems(data.items); setTotal(data.total);
        setSelected(old => data.items.some(s => s.id === old) ? old : data.items[0]?.id || null);
      } catch (e) { if (live) setError(e.message); }
      finally { if (live) setLoading(false); }
    }, 160);
    return () => { live = false; clearTimeout(timer); };
  }, [query, category, source, view, page, refresh]);
  useEffect(() => {
    let live = true; setDetail(null); setTab('overview');
    if (selected) api('/skills/' + selected).then(d => { if (live) setDetail(d); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [selected, refresh]);
  function navigate(v) { setView(v); setCategory(''); setSource(''); setQuery(''); }
  async function favorite(id) {
    try { const r = await post('/skills/' + id + '/favorite'); notify(r.favorite ? 'Saved to your collection' : 'Removed from saved skills'); setRefresh(x => x+1); }
    catch (e) { notify(e.message); }
  }
  async function install() {
    try { const r = await post('/skills/' + selected + '/install'); setModal(''); notify('Installed to ' + r.target); setRefresh(x => x+1); }
    catch (e) { notify(e.message); }
  }
  async function sync(id) {
    try { await post('/sources/' + id + '/sync'); notify('Source sync started'); setRefresh(x => x+1); }
    catch (e) { notify(e.message); }
  }
  const src = stats?.sources.find(s => s.id === detail?.source);
  const current = items.find(s => s.id === selected);
  const nav = (v, Icon, label, count) => <button aria-label={label} title={label} className={'nav-item ' + (view === v ? 'active' : '')} onClick={() => navigate(v)}>
    <span className="nav-icon"><Icon size={17} strokeWidth={1.8}/></span><span>{label}</span>{count != null && <em>{num(count)}</em>}</button>;
  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><Mark/><div><strong>DeepSkills</strong><span>WORKSPACE</span></div></div>
      <div className="side-section"><div className="section-label">WORKSPACE</div>
        {nav('library', Library, 'Skill library', stats?.total)}
        {nav('installed', PackageCheck, 'Installed')}
        {nav('saved', Bookmark, 'Saved', stats?.favorites)}
        {nav('collections', Grid2X2, 'Skillsets')}
        {nav('plugins', Box, 'Plugins')}
        {nav('tools', Terminal, 'MCP tools')}
      </div>
      <div className="side-section sources"><div className="section-label">SOURCES <button title="Manage sources" onClick={() => setModal('sources')}><SlidersHorizontal size={14}/></button></div>
        {(stats?.sources || []).map(s => <button key={s.id} title={s.label} aria-label={'Filter by ' + s.label} className={'source-item ' + (source === s.id ? 'chosen' : '')} onClick={() => { setView('library'); setSource(source === s.id ? '' : s.id); setCategory(''); setQuery(''); }}>
          <i style={{background: s.color}}/><span>{s.label}</span><em>{num(s.count)}</em></button>)}
      </div>
      <div className="side-bottom"><div className="local-dot"/><div><strong>Local workspace</strong><span>Catalog connected</span></div><button title="Manage sources" onClick={() => setModal('sources')}><SlidersHorizontal size={17}/></button></div>
    </aside>
    <div className="shell">
      <header className="topbar"><div className="breadcrumb"><Layers3 size={16}/><span className="compact-brand">DeepSkills</span><span className="workspace-crumb">Workspace</span><ChevronRight size={14}/><b>{{library:'Library',saved:'Saved',collections:'Skillsets',installed:'Installed',plugins:'Plugins',tools:'MCP tools'}[view]}</b></div>
        <div className="top-actions"><button className="connect-button" aria-label="Connect agents" title="Connect agents" onClick={() => setModal('connect')}><Cable size={15}/> <span>Connect agents</span></button><span className="version">LOCAL</span><button className="icon-button" title="About DeepSkills" onClick={() => setModal('about')}><CircleHelp size={18}/></button></div>
      </header>
      <div className="workspace">
        <main className="main">
          <section className="hero"><Art/><div className="hero-content"><div className="eyebrow"><span/> DEEPSKILLS INDEX</div>
            <h1>{{library:'Skill library',saved:'Saved skills',collections:'Skillsets',installed:'Installed skills',plugins:'Plugin catalog',tools:'MCP tools'}[view]}</h1>
            <p>{{library:'Discover reusable capabilities for your AI agents.',saved:'Your bookmarked capabilities, ready to revisit.',collections:'Curated collections for common workflows.',installed:'Skills added to your configured workspace.',plugins:'Explore packaged workflows from indexed publishers.',tools:'Explore tool servers in the public MCP registry.'}[view]}</p>
          </div></section>
          {resourceView ? <ResourceView kind={view} selected={resource} onSelect={setResource} searchRef={searchRef}/> : view === 'collections' ? <div className="collection-grid">{collections.map(c => <article className="collection-card" key={c.id}>
            <Badge skill={c}/><h2>{c.name}</h2><p>{c.description}</p>
            {c.skills.length ? c.skills.map(s => <button key={s.id} onClick={() => { navigate('library'); setQuery(s.name); setSelected(s.id); }}><FileText size={14}/><span>{s.name}</span><ArrowRight size={14}/></button>) : <small>Sync sources to populate this collection.</small>}
          </article>)}</div> : <>
          <div className="searchbox"><Search size={19}/><input ref={searchRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search skills, workflows, or tools…"/>
            {query ? <button onClick={() => setQuery('')} title="Clear search"><X size={16}/></button> : <kbd><Command size={12}/> K</kbd>}</div>
          <div className="filters"><button className={!category ? 'chip selected' : 'chip'} onClick={() => setCategory('')}><Grid2X2 size={14}/> All</button>
            {(stats?.categories || []).map(c => <button key={c.name} className={'chip ' + (category === c.name ? 'selected' : '')} onClick={() => setCategory(c.name)}>{c.name}</button>)}
          </div>
          <div className="results-head"><div><h2>{source ? stats?.sources.find(s => s.id === source)?.label : 'Skills'}</h2><span className="count">{num(total)}</span></div>
            {source ? <button className="text-button" onClick={() => setSource('')}>Clear source <X size={13}/></button> : <span className="sort-label">{query ? 'Relevance' : 'Featured'}</span>}</div>
          {error && <div className="empty">{error} <button onClick={() => setRefresh(x=>x+1)}>Retry</button></div>}
          {!loading && !items.length && !error && <div className="empty"><Search size={24}/><strong>No skills found</strong><span>Try another search or sync a source.</span><button onClick={() => setModal('sources')}>Manage sources</button></div>}
          <div className="skill-list">
            {items.map(s => <button key={s.id} className={'skill-row ' + (selected === s.id ? 'selected-row' : '')} onClick={() => setSelected(s.id)}>
              <Badge skill={s}/><div className="row-body"><div className="row-title">{s.name}{!!s.favorite && <Bookmark size={13} fill="currentColor"/>}</div>
                <p>{s.description}</p><div className="row-meta"><span className="source-tag"><i style={{background: stats?.sources.find(x=>x.id === s.source)?.color}}/>{stats?.sources.find(x=>x.id === s.source)?.label || s.source}</span><span className="meta-divider"/><span>{s.category}</span></div>
              </div><ChevronRight className="row-arrow" size={16}/></button>)}
          </div>
          {total > 30 && <div className="pagination"><button disabled={!page} onClick={() => setPage(p=>p-1)}>Previous</button><span>{page+1} / {Math.ceil(total/30)}</span><button disabled={(page+1)*30 >= total} onClick={() => setPage(p=>p+1)}>Next <ArrowRight size={14}/></button></div>}
          </>}
        </main>
        <aside className="inspector">
          <div className="inspector-bar"><span><Layers3 size={15}/> INSPECTOR</span><span className="inspector-dot"/></div>
          {resourceView ? <ResourceInspector resource={resource} kind={view} onSkill={s => { navigate('library'); setQuery(s.name); setSelected(s.id); }}/> : detail && current ? <>
            <div className="detail-top"><Badge skill={detail}/><div className="detail-actions"><button className={'icon-button ' + (current.favorite ? 'lit' : '')} title="Toggle saved skill" onClick={() => favorite(selected)}><Bookmark size={17} fill={current.favorite ? 'currentColor' : 'none'}/></button></div></div>
            <h2 className="detail-title">{detail.name}</h2><p className="detail-desc">{detail.description}</p>
            <div className="detail-tags"><span>{detail.category}</span><span><i style={{background: src?.color}}/>{src?.label}</span></div>
            <button className="primary" onClick={() => setModal('install')}><Download size={16}/> Install skill</button>
            <div className="detail-tabs"><button className={tab === 'overview' ? 'on' : ''} onClick={() => setTab('overview')}>Overview</button><button className={tab === 'file' ? 'on' : ''} onClick={() => setTab('file')}>SKILL.md</button></div>
            {tab === 'overview' ? <><div className="detail-label">SOURCE</div>
              <a className="repo-link" href={`https://github.com/${detail.repo}/blob/${detail.revision}/${detail.file}`} target="_blank" rel="noreferrer"><Code2 size={16}/><span>{detail.repo}</span><ArrowUpRight size={14}/></a>
              <div className="detail-label">REVISION</div><div className="revision"><span className="mono">{detail.revision.slice(0, 12)}</span><Check size={14}/></div>
              <div className="detail-label">LOCATION</div><div className="location"><Folder size={15}/><span>{detail.file}</span></div>
              <div className="detail-label">WORKFLOW PREVIEW</div><pre className="preview">{detail.content.replace(/^---[\s\S]*?\n---\s*/, '').slice(0, 1200)}</pre>
            </> : <pre className="preview full">{detail.content}</pre>}
          </> : <div className="inspector-empty"><FileText size={22}/> Select a skill to inspect its details.</div>}
        </aside>
      </div>
    </div>
    {notice && <div className="toast" role="status"><Check size={16}/>{notice}<button onClick={() => setNotice('')}><X size={14}/></button></div>}
    {modal && <div className="overlay" onMouseDown={() => setModal('')}><div className="dialog" role="dialog" aria-modal="true" onMouseDown={e => e.stopPropagation()}>
      <div className="dialog-head"><h2>{modal === 'install' ? 'Install skill' : modal === 'sources' ? 'Catalog sources' : modal === 'connect' ? 'Connect AI agents' : 'About DeepSkills'}</h2><button className="icon-button" onClick={() => setModal('')}><X size={18}/></button></div>
      {modal === 'install' ? <><p>Install <b>{detail?.name}</b> into the workspace’s <code>.agents/skills</code> directory.</p><div className="path-box">{stats?.workspace}</div><p>Existing skills with the same name will be preserved.</p><div className="dialog-actions"><button onClick={() => setModal('')}>Cancel</button><button className="primary" onClick={install}><Download size={15}/> Install skill</button></div></>
      : modal === 'sources' ? <><p>Refresh a source to download its latest snapshot and rebuild its index.</p><div className="source-manager">{stats?.sources.map(s => <div key={s.id}><i style={{background:s.color}}/><span><b>{s.label}</b><small>{s.error || (s.synced ? 'Synced ' + new Date(s.synced).toLocaleDateString() : 'Not synced')}</small></span><button disabled={stats.syncing.includes(s.id)} onClick={() => sync(s.id)}><RefreshCw size={14}/>{stats.syncing.includes(s.id) ? 'Syncing' : 'Sync'}</button></div>)}</div></>
      : modal === 'connect' ? <>
        <div className="setup-banner"><div className="setup-banner-icon"><Cable size={20}/></div><div><span>UNIVERSAL MCP SETUP</span><h3>Connect DeepSkills once</h3><p>Use one command across detected AI applications.</p></div></div>
        <div className="setup-step"><span>01</span><div><b>Open PowerShell</b><small>Run inside this workspace.</small></div></div>
        <div className="path-box setup-command">{stats?.setupCommand || 'Run scripts/Connect-DeepSkills.ps1 from the DeepSkills folder.'}</div>
        <div className="dialog-actions"><button className="primary" onClick={async () => { try { await navigator.clipboard.writeText(stats.setupCommand); notify('Command copied'); } catch { notify('Select and copy the command manually'); } }}><Copy size={15}/> Copy command</button></div>
        <div className="setup-step"><span>02</span><div><b>Restart connected apps</b><small>Existing entries stay intact; changed files receive backups.</small></div></div>
        <div className="host-grid" aria-label="Supported AI applications">
          {['Claude Desktop','Claude Code','Codex','Cursor','VS Code','VS Code Insiders','Gemini CLI','Cline','Windsurf','OpenCode'].map(name => <span key={name}><Check size={12}/>{name}</span>)}
        </div>
        <p className="setup-note">Add <code>-Preview</code> to inspect changes first. Web-only services require their own hosted connector setup.</p>
      </> : <><Mark/><p>DeepSkills is a local catalog for discovering and installing reusable AI agent skills. Search indexed sources, inspect their instructions, and install selected skills into your workspace.</p><p>Use Ctrl+K to search. Manage source snapshots from the sidebar.</p></>} 
    </div></div>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
