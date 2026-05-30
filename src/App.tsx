import React, { useState, useEffect, useCallback } from 'react';
import {
  Database, Cpu, HardDrive, Search, RefreshCw,
  Activity, Server, Send, Clock,
  AlertCircle, Zap, Globe, Layers, Box,
  MemoryStick, MessageSquare, Brain, Hash, Sparkles, Archive, Menu, X, Settings,
  Trash2, Circle, Target, FileText, Upload, ChevronDown, ChevronRight, Plus, File
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import * as api from './lib/api';
import './App.css';

// ── Types ─────────────────────────────────────────────────────────────
interface ContainerStat { name: string; cpu: string; memUsage: string; memLimit: string; memPerc: string; netIO: string; status: string; }
interface HealthInfo { status: string; version: string; engine: string; llm_provider: string; llm_model: string; embedding_model: string; embedding_dim: number; vectors_indexed: number; features: string[]; }
interface CollectionInfo { points_count: number; indexed_vectors_count: number; optimizer_status: string; vector_size: number; distance: string; segments_count: number; }
interface SearchResult { id: string; score: number; text: string; source: string; }
interface SystemDetails {
  version: string; collection: string; cache_collection: string;
  cache_threshold: number; cache_ttl_hours: number; context_max_tokens: number;
  top_k: number; chunk_size: number; chunk_overlap: number; rerank_top_k: number;
  llm_provider: string; llm_model: string;
  system: { cpu_count: number; total_ram_mb: number; available_ram_mb: number; disk_free_gb: number; };
}
interface CacheStats { in_memory_entries: number; threshold: number; max_entries: number; ttl_hours: number; hit_rate: number; total_requests: number; engine: string; }
interface ContextStats {
  session_id: string; total_messages: number; total_tokens: number; token_limit: number;
  utilization_pct: number; role_breakdown: { user: number; assistant: number; system: number };
  summary_messages: number; should_summarize: boolean; message_count_threshold: number;
}
interface QueryResult {
  answer: string; sources: SearchResult[]; question: string; retrieved_chunks?: number;
  cache_hit?: boolean; cache_source?: string; cache_score?: number; complexity?: string;
  age_seconds?: number; model?: string;
}


// ── Helpers ──────────────────────────────────────────────────────────────
function cn(...cls: (string | undefined | false)[]) { return cls.filter(Boolean).join(' '); }
function formatBytes(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb.toFixed(0)} MB`;
}
function parseCPU(s: string): number { return parseFloat(s.replace('%', '')) || 0; }
function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}
function clamp(v: number, min: number, max: number) { return Math.min(Math.max(v, min), max); }
function fmtNum(n: number): string { return n.toLocaleString(); }
function fmtPct(v: number): string { return `${v.toFixed(1)}%`; }
function getCPUColor(v: number): string {
  if (v > 70) return 'var(--accent-red)';
  if (v > 40) return 'var(--accent-amber)';
  return 'var(--accent-green)';
}

// ── Stat Card ─────────────────────────────────────────────────────────────
function StatCard({ icon: Icon, label, value, sub, trend }: {
  icon: React.FC<any>; label: string; value: string | number; sub?: string; trend?: string;
}) {
  return (
    <div className="stat-card">
      <div className="stat-icon-wrap">
        <Icon size={18} />
      </div>
      <div className="stat-body">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
      {trend && <div className={`stat-trend ${trend.startsWith('+') ? 'up' : 'down'}`}>{trend}</div>}
    </div>
  );
}

// ── Container Card ──────────────────────────────────────────────────────
function ContainerCard({ stat }: { stat: ContainerStat }) {
  const cpu = parseCPU(stat.cpu);
  const memPct = parseFloat(stat.memPerc);
  const nameMap: Record<string, { label: string; icon: React.FC<any>; tint: string }> = {
    hermes_rag_api: { label: 'FAISS API', icon: Server, tint: 'green' },
  };
  const info = nameMap[stat.name] || { label: stat.name, icon: Box, tint: 'slate' };
  const Icon = info.icon;
  const healthy = stat.status === 'running' || stat.status === 'healthy';

  return (
    <div className="container-card">
      <div className="container-header">
        <div className={`container-icon tint-${info.tint}`}><Icon size={16} /></div>
        <div className="container-info">
          <span className="container-name">{info.label}</span>
          <span className="container-sub">{stat.name}</span>
        </div>
        <div className={`status-indicator ${healthy ? 'healthy' : 'error'}`} />
      </div>
      <div className="container-metrics">
        <div className="metric-row">
          <span className="metric-label">CPU</span>
          <span className="metric-value mono">{stat.cpu}</span>
          <div className="metric-bar">
            <div className="metric-fill" style={{ width: `${Math.min(cpu, 100)}%`, background: getCPUColor(cpu) }} />
          </div>
        </div>
        <div className="metric-row">
          <span className="metric-label">RAM</span>
          <span className="metric-value mono">{stat.memUsage}/{stat.memLimit}</span>
          <div className="metric-bar">
            <div className="metric-fill" style={{ width: `${Math.min(memPct, 100)}%`, background: 'var(--accent-cyan)' }} />
          </div>
        </div>
      </div>
      <div className="container-footer">
        <span className="container-netio mono">{stat.netIO}</span>
      </div>
    </div>
  );
}

// ── Badge ─────────────────────────────────────────────────────────────
function Badge({ color = 'purple', children }: { color?: string; children: React.ReactNode }) {
  return <span className={`badge badge-${color}`}>{children}</span>;
}

// ── Progress Bar ─────────────────────────────────────────────────────
function ProgressBar({ value, color, height = 6 }: { value: number; color?: string; height?: number }) {
  return (
    <div className="progress-bar" style={{ height }}>
      <div className="progress-fill" style={{ width: `${clamp(value, 0, 100)}%`, background: color || 'var(--accent-purple)' }} />
    </div>
  );
}

// ── Section Title ────────────────────────────────────────────────────
function SectionTitle({ icon: Icon, children }: { icon: React.FC<any>; children: React.ReactNode }) {
  return (
    <div className="section-title">
      <Icon size={16} />
      <span>{children}</span>
    </div>
  );
}

// ── Page: Overview ──────────────────────────────────────────────────
function OverviewPage({ health, details, collection, containers, cacheStats, onRefresh }: {
  health: HealthInfo | null; details: SystemDetails | null; collection: CollectionInfo | null;
  containers: ContainerStat[]; cacheStats: CacheStats | null; onRefresh: () => void;
}) {
  const memAvail = details?.system?.available_ram_mb ?? 0;
  const memTotal = details?.system?.total_ram_mb ?? 0;
  const memUsedPct = memTotal > 0 ? ((memTotal - memAvail) / memTotal * 100) : 0;
  const cacheHitRate = cacheStats?.total_requests ? cacheStats.hit_rate : '—';
  const cacheSub = cacheStats?.total_requests ? `${cacheStats.total_requests} requests` : 'No query data';

  const chartData = containers.map(c => ({
    name: c.name.replace('hermes_', ''),
    cpu: parseCPU(c.cpu),
    ram: parseFloat(c.memPerc),
  }));

  return (
    <div className="page">
      <div className="page-header">
        <h2 className="page-title">System Overview</h2>
        <button className="btn-icon" onClick={onRefresh} title="Refresh">
          <RefreshCw size={14} />
        </button>
      </div>

      {/* Stat row */}
      <div className="stats-grid">
        <StatCard icon={Database} label="Total Chunks" value={fmtNum(collection?.points_count ?? 0)} sub={`${collection?.vector_size ?? 384} dim · ${collection?.distance}`} />
        <StatCard icon={MemoryStick} label="Cache Hit Rate" value={cacheHitRate === '—' ? '—' : `${cacheHitRate}%`} sub={cacheSub} />
        <StatCard icon={HardDrive} label="Memory Usage" value={fmtPct(memUsedPct)} sub={`${formatBytes(memTotal - memAvail)} used of ${formatBytes(memTotal)}`} />
        <StatCard icon={Zap} label="API Status" value={health?.status === 'ok' ? 'Healthy' : 'Down'} sub={health ? `${health.llm_model} · ${health.llm_provider}` : '—'} />
      </div>

      {/* Container status */}
      <div className="section">
        <SectionTitle icon={Box}>Container Status</SectionTitle>
        <div className="container-grid">
          {containers.map(c => <ContainerCard key={c.name} stat={c} />)}
        </div>
      </div>

      {/* Resource chart */}
      <div className="card">
        <div className="card-header">
          <SectionTitle icon={Activity}>Resource Usage</SectionTitle>
        </div>
        <div className="chart-area">
          <ResponsiveContainer width="100%" height={180}>
            <AreaChart data={chartData}>
              <XAxis dataKey="name" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={{ stroke: 'var(--border)' }} />
              <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} unit="%" />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 12 }} />
              <Area type="monotone" dataKey="cpu" name="CPU %" stroke="var(--accent-purple)" fill="rgba(124,58,237,0.15)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
          <ResponsiveContainer width="100%" height={180}>
            <AreaChart data={chartData}>
              <XAxis dataKey="name" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={{ stroke: 'var(--border)' }} />
              <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} unit="%" />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 12 }} />
              <Area type="monotone" dataKey="ram" name="RAM %" stroke="var(--accent-cyan)" fill="rgba(6,182,212,0.15)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* System info */}
      <div className="card">
        <div className="card-header">
          <SectionTitle icon={Settings}>System Information</SectionTitle>
        </div>
        <div className="info-grid">
          {[
            { label: 'LLM Provider', value: health?.llm_provider || '—', color: 'green' },
            { label: 'Model', value: health?.llm_model || '—', color: 'cyan' },
            { label: 'Collection', value: health?.collection || '—', color: 'purple' },
            { label: 'CPU Cores', value: `${details?.system?.cpu_count ?? 0}`, color: 'slate' },
            { label: 'Disk Free', value: `${details?.system?.disk_free_gb?.toFixed(1) ?? 0} GB`, color: 'slate' },
            { label: 'Version', value: details?.version || '—', color: 'slate' },
          ].map(item => (
            <div key={item.label} className="info-item">
              <span className="info-label">{item.label}</span>
              <span className={`info-value color-${item.color}`}>{item.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Page: Search ─────────────────────────────────────────────────────
function SearchPage() {
  const [mode, setMode] = useState<'search' | 'query'>('search');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [cacheInfo, setCacheInfo] = useState<{ hit: boolean; score?: number } | null>(null);

  const handleSearch = async () => {
    if (!question.trim()) return;
    setLoading(true); setError(''); setResults([]); setAnswer(''); setCacheInfo(null);
    try {
      if (mode === 'search') {
        const data = await api.search(question);
        setResults(data);
      } else {
        const data: QueryResult = await api.queryRAG(question);
        setAnswer(data.answer);
        if (data.sources) setResults(data.sources);
        if (data.cache_hit !== undefined) setCacheInfo({ hit: data.cache_hit, score: data.cache_score });
      }
    } catch (e: any) { setError(e.message || 'Search failed'); }
    finally { setLoading(false); }
  };

  return (
    <div className="page">
      <div className="page-header">
        <h2 className="page-title">Search & Query</h2>
      </div>

      <div className="card">
        {/* Mode toggle */}
        <div className="mode-toggle">
          <button className={cn('mode-btn', mode === 'search' && 'active')} onClick={() => setMode('search')}>
            <Search size={14} /> Vector Search
          </button>
          <button className={cn('mode-btn', mode === 'query' && 'active')} onClick={() => setMode('query')}>
            <Brain size={14} /> LLM Query
          </button>
        </div>

        {/* Input */}
        <div className="query-input-wrap">
          <textarea
            className="query-input"
            placeholder={mode === 'search' ? 'Search vector store for relevant chunks...' : 'Ask a question — gets LLM-powered answer with sources...'}
            value={question}
            onChange={e => setQuestion(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), handleSearch())}
            rows={3}
          />
          <div className="query-input-footer">
            <span className="char-count">{question.length} chars</span>
            <button className="btn-primary" onClick={handleSearch} disabled={loading || !question.trim()}>
              {loading ? <div className="spinner-sm" /> : <Send size={14} />}
              {mode === 'search' ? 'Search' : 'Query'}
            </button>
          </div>
        </div>

        {error && (
          <div className="error-banner">
            <AlertCircle size={14} /> {error}
          </div>
        )}

        {cacheInfo && (
          <div className={cn('cache-indicator', cacheInfo.hit ? 'hit' : 'miss')}>
            <Sparkles size={14} />
            {cacheInfo.hit ? `Cache HIT — similarity ${(cacheInfo.score! * 100).toFixed(1)}%` : 'Cache MISS — generating fresh answer'}
          </div>
        )}

        {answer && (
          <div className="answer-box">
            <div className="answer-header">
              <Brain size={14} />
              <span>LLM Answer</span>
            </div>
            <p className="answer-text">{answer}</p>
          </div>
        )}

        {results.length > 0 && (
          <div className="results-list">
            {results.map((r, i) => (
              <div key={i} className="result-item">
                <div className="result-meta">
                  <Badge color={r.score > 0.85 ? 'green' : r.score > 0.7 ? 'amber' : 'purple'}>
                    {(r.score * 100).toFixed(1)}%
                  </Badge>
                  {r.source && <span className="result-source">{r.source}</span>}
                </div>
                <p className="result-text">{r.text}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Page: Cache ─────────────────────────────────────────────────────
function CachePage({ details }: { details: SystemDetails | null }) {
  const [stats, setStats] = useState<CacheStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const refresh = async () => {
    setLoading(true);
    try { const s = await api.getCacheStats(); setStats(s); setMsg(''); }
    catch (e: any) { setMsg(`Error: ${e.message}`); }
    setLoading(false);
  };

  const handleClear = async () => {
    if (!confirmClear) { setConfirmClear(true); return; }
    try {
      const r = await api.clearCache();
      setMsg(r.message || 'Cache cleared'); setConfirmClear(false);
      refresh();
    } catch (e: any) { setMsg(`Error: ${e.message}`); }
  };

  useEffect(() => { refresh(); }, []);

  return (
    <div className="page">
      <div className="page-header">
        <h2 className="page-title">Cache Management</h2>
        <div className="flex gap-2">
          <button className="btn-icon" onClick={refresh} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} /></button>
          <button className={cn('btn-danger', confirmClear ? 'active' : '')} onClick={handleClear}>
            <Trash2 size={14} /> {confirmClear ? 'Confirm Clear' : 'Clear Cache'}
          </button>
        </div>
      </div>

      {/* Metric tiles */}
      <div className="stats-grid">
        <StatCard icon={Database} label="Indexed Entries" value={fmtNum(stats?.in_memory_entries ?? 0)} sub="FAISS in-process cache" />
        <StatCard icon={MemoryStick} label="In-Memory" value={fmtNum(stats?.in_memory_entries ?? 0)} sub="LRU fast-path cache" />
        <StatCard icon={Target} label="Threshold" value={stats?.threshold ?? '—'} sub="min cosine similarity" />
        <StatCard icon={Clock} label="TTL" value={`${stats?.ttl_hours ?? details?.cache_ttl_hours ?? 168}h`} sub="auto-expiry window" />
      </div>

      {/* How it works */}
      <div className="card">
        <div className="card-header">
          <SectionTitle icon={Brain}>How Semantic Cache Works</SectionTitle>
        </div>
        <div className="steps-list">
          {[
            { n: '1', label: 'Check', desc: 'On every query, check if a similar question (cosine ≥ threshold) exists in cache', color: 'purple' },
            { n: '2', label: 'Hit', desc: 'Cache hit → return cached answer instantly, no LLM call needed', color: 'green' },
            { n: '3', label: 'Miss', desc: 'Cache miss → call LLM, store result in in-process cache for future hits', color: 'cyan' },
            { n: '4', label: 'Expire', desc: `Entries older than ${stats?.ttl_hours ?? details?.cache_ttl_hours ?? 168}h auto-expire via TTL`, color: 'amber' },
          ].map(s => (
            <div key={s.n} className="step-item">
              <div className={`step-num color-${s.color}`}>{s.n}</div>
              <div>
                <span className="step-label">{s.label}:</span> <span className="step-desc">{s.desc}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {msg && <div className="msg-text">{msg}</div>}
    </div>
  );
}

// ── Page: Context ───────────────────────────────────────────────────
function ContextPage({ details }: { details: SystemDetails | null }) {
  const [stats, setStats] = useState<ContextStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmSummarize, setConfirmSummarize] = useState(false);
  const sessionId = 'default';

  const refresh = async () => {
    setLoading(true);
    try { const s = await api.getContextStats(sessionId); setStats(s); setMsg(''); }
    catch (e: any) { setMsg(`Error: ${e.message}`); }
    setLoading(false);
  };

  const handleSummarize = async () => {
    if (!confirmSummarize) { setConfirmSummarize(true); return; }
    try {
      const r = await api.summarizeContext(sessionId);
      setMsg(`Summarized ${r.messages_summarized} messages — saved ~${r.tokens_saved} tokens`);
      setConfirmSummarize(false);
      refresh();
    } catch (e: any) { setMsg(`Error: ${e.message}`); }
  };

  const handleClear = async () => {
    if (!confirmClear) { setConfirmClear(true); return; }
    try {
      const r = await api.clearContext(sessionId);
      setMsg(`Cleared ${r.cleared} messages`); setConfirmClear(false);
      refresh();
    } catch (e: any) { setMsg(`Error: ${e.message}`); }
  };

  useEffect(() => { refresh(); }, []);

  const pct = stats ? clamp(stats.utilization_pct, 0, 100) : 0;
  const pctColor = pct > 85 ? 'red' : pct > 60 ? 'amber' : 'green';

  return (
    <div className="page">
      <div className="page-header">
        <h2 className="page-title">Context Management</h2>
        <div className="flex gap-2">
          <button className="btn-icon" onClick={refresh} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} /></button>
          <button className={cn('btn-secondary', confirmSummarize ? 'active' : '')} onClick={handleSummarize}>
            <Archive size={14} /> {confirmSummarize ? 'Confirm' : 'Summarize'}
          </button>
          <button className={cn('btn-danger', confirmClear ? 'active' : '')} onClick={handleClear}>
            <Trash2 size={14} /> {confirmClear ? 'Confirm Clear' : 'Clear'}
          </button>
        </div>
      </div>

      {/* Token gauge */}
      <div className="card">
        <div className="token-gauge">
          <div className="gauge-label">Session Token Utilization</div>
          <div className="gauge-value-row">
            <span className={`gauge-pct color-${pctColor}`}>{pct.toFixed(1)}%</span>
            <span className="gauge-tokens">{fmtNum(stats?.total_tokens ?? 0)} / {fmtNum(stats?.token_limit ?? details?.context_max_tokens ?? 8000)} tokens</span>
          </div>
          <div className="progress-bar" style={{ height: 10 }}>
            <div className="progress-fill" style={{ width: `${pct}%`, background: `var(--accent-${pctColor === 'red' ? 'red' : pctColor === 'amber' ? 'amber' : 'green'})` }} />
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div className="stats-grid">
        <StatCard icon={MessageSquare} label="Messages" value={stats?.total_messages ?? 0} />
        <StatCard icon={Hash} label="Total Tokens" value={fmtNum(stats?.total_tokens ?? 0)} />
        <StatCard icon={Layers} label="Token Limit" value={fmtNum(stats?.token_limit ?? details?.context_max_tokens ?? 8000)} />
        <StatCard icon={Archive} label="Summarized" value={stats?.summary_messages ?? 0} />
        <StatCard icon={AlertCircle} label="Needs Summary" value={stats?.should_summarize ? 'YES' : 'NO'} sub={stats?.should_summarize ? 'Approaching limit' : 'OK'} />
      </div>

      {/* Role breakdown */}
      {stats && (
        <div className="card">
          <div className="card-header"><SectionTitle icon={Layers}>Message Breakdown</SectionTitle></div>
          <div className="role-grid">
            {[
              { role: 'User', count: stats.role_breakdown.user, color: 'purple' },
              { role: 'Assistant', count: stats.role_breakdown.assistant, color: 'green' },
              { role: 'System', count: stats.role_breakdown.system, color: 'amber' },
            ].map(r => (
              <div key={r.role} className="role-item">
                <div className={`role-count color-${r.color}`}>{r.count}</div>
                <div className="role-label">{r.role}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {msg && <div className="msg-text">{msg}</div>}
    </div>
  );
}

// ── Page: Config ─────────────────────────────────────────────────────
function ConfigPage({ details, collection }: { details: SystemDetails | null; collection: CollectionInfo | null }) {
  const cpuAvail = details?.system?.cpu_count ?? 0;
  const ramTotal = details?.system?.total_ram_mb ?? 0;
  const ramAvail = details?.system?.available_ram_mb ?? 0;
  const ramUsed = ramTotal - ramAvail;
  const diskFree = details?.system?.disk_free_gb ?? 0;

  return (
    <div className="page">
      <div className="page-header">
        <h2 className="page-title">Config & System</h2>
      </div>

      {/* Settings grid */}
      <div className="card">
        <div className="card-header"><SectionTitle icon={Settings}>System Configuration</SectionTitle></div>
        <div className="config-grid">
          {[
            { label: 'Chunk Size', value: `${details?.chunk_size ?? 512} tokens`, icon: Layers },
            { label: 'Chunk Overlap', value: `${details?.chunk_overlap ?? 64} tokens`, icon: RefreshCw },
            { label: 'Top-K (Retrieval)', value: details?.top_k?.toString() ?? '8', icon: Search },
            { label: 'Rerank Top-K', value: details?.rerank_top_k?.toString() ?? '3', icon: Target },
            { label: 'Cache Threshold', value: details?.cache_threshold?.toString() ?? '0.85', icon: MemoryStick },
            { label: 'Cache TTL', value: `${details?.cache_ttl_hours ?? 168}h`, icon: Clock },
            { label: 'Context Max Tokens', value: fmtNum(details?.context_max_tokens ?? 8000), icon: MessageSquare },
            { label: 'LLM Model', value: details?.llm_model ?? '—', icon: Brain },
            { label: 'LLM Provider', value: details?.llm_provider ?? '—', icon: Globe },
            { label: 'Vector Collection', value: details?.collection ?? 'hermes_docs', icon: Database },
            { label: 'Cache Collection', value: details?.cache_collection ?? 'semantic_cache', icon: Archive },
            { label: 'Embedding Model', value: 'all-MiniLM-L6-v2 (384 dim)', icon: Cpu },
          ].map(item => (
            <div key={item.label} className="config-item">
              <div className="config-icon"><item.icon size={14} /></div>
              <div className="config-info">
                <span className="config-label">{item.label}</span>
                <span className="config-value mono">{item.value}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* System info */}
      <div className="card">
        <div className="card-header"><SectionTitle icon={HardDrive}>System Resources</SectionTitle></div>
        <div className="resource-bars">
          <div className="resource-item">
            <div className="resource-header">
              <span>CPU Cores</span>
              <span className="mono">{cpuAvail}</span>
            </div>
          </div>
          <div className="resource-item">
            <div className="resource-header">
              <span>RAM</span>
              <span className="mono">{formatBytes(ramUsed)} / {formatBytes(ramTotal)}</span>
            </div>
            <ProgressBar value={(ramUsed / ramTotal * 100) || 0} color="var(--accent-cyan)" height={8} />
          </div>
          <div className="resource-item">
            <div className="resource-header">
              <span>Disk Free</span>
              <span className="mono">{diskFree.toFixed(1)} GB</span>
            </div>
            <ProgressBar value={Math.min(diskFree / 100 * 100, 100)} color="var(--accent-purple)" height={8} />
          </div>
        </div>
      </div>

      {/* Vector info */}
      <div className="card">
        <div className="card-header"><SectionTitle icon={Search}>Vector Configuration</SectionTitle></div>
        <div className="config-grid">
          {[
            { label: 'Vector Size', value: `${collection?.vector_size ?? 384} dimensions`, icon: Hash },
            { label: 'Distance Metric', value: collection?.distance ?? 'Cosine', icon: Target },
            { label: 'Indexed Vectors', value: fmtNum(collection?.indexed_vectors_count ?? 0), icon: Database },
            { label: 'Segments', value: collection?.segments_count?.toString() ?? '—', icon: Layers },
            { label: 'Optimizer Status', value: collection?.optimizer_status ?? '—', icon: Activity },
          ].map(item => (
            <div key={item.label} className="config-item">
              <div className="config-icon"><item.icon size={14} /></div>
              <div className="config-info">
                <span className="config-label">{item.label}</span>
                <span className="config-value mono">{item.value}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Page: Documents ────────────────────────────────────────────────────
function DocumentsPage({ onRefresh }: { onRefresh: () => void }) {
  const [docs, setDocs] = useState<api.DocumentGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedDoc, setExpandedDoc] = useState<string | null>(null);
  const [ingestText, setIngestText] = useState('');
  const [ingestTitle, setIngestTitle] = useState('');
  const [ingestLoading, setIngestLoading] = useState(false);
  const [ingestMsg, setIngestMsg] = useState('');
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deleteDocName, setDeleteDocName] = useState<string | null>(null);
  const [deleteDocConfirm, setDeleteDocConfirm] = useState(false);

  const loadDocs = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getAllChunks(500);
      setDocs(data.documents);
    } catch (e: any) { setError(e.message); }
    setLoading(false);
  };

  const handleIngest = async () => {
    if (!ingestText.trim()) return;
    setIngestLoading(true);
    setIngestMsg('');
    try {
      const r = await api.ingestText(ingestText, ingestTitle || 'dashboard');
      setIngestMsg(`Created ${r.chunks_created} chunk(s)`);
      setIngestText('');
      setIngestTitle('');
      loadDocs();
      onRefresh();
    } catch (e: any) { setIngestMsg(`Error: ${e.message}`); }
    setIngestLoading(false);
  };

  const handleDeleteAll = async () => {
    if (!confirmDeleteAll) { setConfirmDeleteAll(true); return; }
    try {
      await api.deleteAllChunks();
      setConfirmDeleteAll(false);
      loadDocs();
      onRefresh();
    } catch (e: any) { setError(e.message); }
  };

  const handleDeleteDoc = async (name: string) => {
    if (!deleteDocConfirm) { setDeleteDocName(name); setDeleteDocConfirm(true); return; }
    try {
      await api.deleteDocument(name);
      setDeleteDocName(null);
      setDeleteDocConfirm(false);
      loadDocs();
      onRefresh();
    } catch (e: any) { setError(e.message); }
  };

  useEffect(() => { loadDocs(); }, []);

  const totalChunks = docs.reduce((s, d) => s + d.count, 0);

  return (
    <div className="page">
      <div className="page-header">
        <h2 className="page-title">Documents & Chunks</h2>
        <div className="flex gap-2">
          <button className="btn-icon" onClick={loadDocs} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
          <button className={cn('btn-danger', confirmDeleteAll ? 'active' : '')} onClick={handleDeleteAll}>
            <Trash2 size={14} /> {confirmDeleteAll ? 'Confirm Delete ALL' : 'Delete All'}
          </button>
        </div>
      </div>

      {/* Summary stats */}
      <div className="stats-grid" style={{ marginBottom: 24 }}>
        <StatCard icon={FileText} label="Documents" value={docs.length} sub="grouped by source" />
        <StatCard icon={Hash} label="Total Chunks" value={totalChunks} sub={`across all docs`} />
        <StatCard icon={Database} label="Indexed" value={docs.reduce((s, d) => s + (d.count || 0), 0)} sub="vectors in FAISS" />
      </div>

      {/* Ingest box */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <SectionTitle icon={Upload}>Add Document</SectionTitle>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            className="query-input"
            style={{ height: 40, padding: '0 12px', borderRadius: 8 }}
            placeholder="Document title (optional, defaults to source tag)"
            value={ingestTitle}
            onChange={e => setIngestTitle(e.target.value)}
          />
          <textarea
            className="query-input"
            placeholder="Paste document text here to chunk and embed into the vector store..."
            value={ingestText}
            onChange={e => setIngestText(e.target.value)}
            rows={4}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            {ingestMsg && <span className="text-muted" style={{ fontSize: 13, alignSelf: 'center' }}>{ingestMsg}</span>}
            <button className="btn-primary" onClick={handleIngest} disabled={ingestLoading || !ingestText.trim()}>
              {ingestLoading ? <div className="spinner-sm" /> : <Plus size={14} />}
              Ingest
            </button>
          </div>
        </div>
      </div>

      {/* Document list */}
      {loading ? (
        <div className="loading-state"><div className="spinner-sm" /><span>Loading docs...</span></div>
      ) : error ? (
        <div className="error-banner"><AlertCircle size={14} /> {error}</div>
      ) : docs.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 32 }}>
          <File size={32} style={{ opacity: 0.3, margin: '0 auto 12px' }} />
          <div className="text-muted">No documents yet — ingest some text above</div>
        </div>
      ) : (
        <div className="card">
          <div className="card-header">
            <SectionTitle icon={FileText}>Document Groups ({docs.length})</SectionTitle>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {docs.map(doc => {
              const isExpanded = expandedDoc === doc.title;
              return (
                <div key={doc.title} className="doc-group-item">
                  <div
                    className="doc-group-header"
                    onClick={() => setExpandedDoc(isExpanded ? null : doc.title)}
                    style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px' }}
                  >
                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <FileText size={14} style={{ color: 'var(--accent-purple)' }} />
                    <span style={{ flex: 1, fontWeight: 500 }}>{doc.title}</span>
                    <span className="badge badge-purple" style={{ fontSize: 11 }}>{doc.count} chunks</span>
                    <button
                      className="btn-icon-sm"
                      onClick={(e) => { e.stopPropagation(); handleDeleteDoc(doc.title); }}
                      title="Delete document"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  {deleteDocName === doc.title && (
                    <div style={{ padding: '8px 12px 8px 36px', display: 'flex', gap: 8, alignItems: 'center' }}>
                      <span className="text-muted" style={{ fontSize: 12 }}>Delete all chunks from "{doc.title}"?</span>
                      <button className="btn-danger" style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => handleDeleteDoc(doc.title)}>Confirm</button>
                      <button className="btn-secondary" style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => { setDeleteDocName(null); setDeleteDocConfirm(false); }}>Cancel</button>
                    </div>
                  )}
                  {isExpanded && (
                    <div style={{ padding: '0 12px 12px 36px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {doc.chunks.map((chunk) => (
                        <div key={chunk.id} className="chunk-item">
                          <div className="chunk-meta">
                            <span className="badge badge-green" style={{ fontSize: 10 }}>#{chunk.chunk_index}</span>
                            <span className="text-muted" style={{ fontSize: 11 }}>{chunk.text.length} chars</span>
                          </div>
                          <p className="chunk-text">{chunk.text.length > 300 ? chunk.text.slice(0, 300) + '...' : chunk.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Page: Docker ─────────────────────────────────────────────────────
function DockerPage({ containers }: { containers: ContainerStat[] }) {
  const chartData = containers.map(c => ({ name: c.name.replace('hermes_', ''), cpu: parseCPU(c.cpu), ram: parseFloat(c.memPerc) }));

  return (
    <div className="page">
      <div className="page-header">
        <h2 className="page-title">FAISS RAG API — System Info</h2>
      </div>

      {/* Container cards */}
      <div className="container-grid">
        {containers.map(c => <ContainerCard key={c.name} stat={c} />)}
      </div>

      {/* Charts */}
      <div className="card">
        <div className="card-header"><SectionTitle icon={Activity}>CPU & Memory Distribution</SectionTitle></div>
        <div className="chart-area">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartData} barGap={8}>
              <XAxis dataKey="name" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={{ stroke: 'var(--border)' }} />
              <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} unit="%" />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 12 }} />
              <Bar dataKey="cpu" name="CPU %" fill="var(--accent-purple)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="ram" name="RAM %" fill="var(--accent-cyan)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Raw table */}
      <div className="card">
        <div className="card-header"><SectionTitle icon={Server}>Raw Stats</SectionTitle></div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Container</th><th>CPU</th><th>Memory Usage</th><th>Memory %</th><th>Network I/O</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {containers.map(c => (
              <tr key={c.name}>
                <td className="mono color-purple">{c.name}</td>
                <td className="mono">{c.cpu}</td>
                <td className="mono">{c.memUsage} / {c.memLimit}</td>
                <td className="mono">{c.memPerc}</td>
                <td className="mono text-muted">{c.netIO}</td>
                <td><Badge color={c.status === 'running' ? 'green' : 'red'}>{c.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Sidebar ─────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'cache', label: 'Cache', icon: MemoryStick },
  { id: 'context', label: 'Context', icon: MessageSquare },
  { id: 'config', label: 'Config', icon: Settings },
  { id: 'docker', label: 'Docker', icon: Box },
];

function Sidebar({ activeTab, onNavigate, sidebarOpen, onToggleSidebar }: {
  activeTab: string; onNavigate: (id: string) => void; sidebarOpen: boolean; onToggleSidebar: () => void;
}) {
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      <div className={cn('sidebar-backdrop', sidebarOpen ? 'open' : '')} onClick={onToggleSidebar} />
      <aside className={cn('sidebar', sidebarOpen ? 'open' : '')}>
        <div className="sidebar-top">
          <div className="sidebar-logo">
            <div className="logo-icon"><Layers size={20} /></div>
            <div className="logo-text">
              <span className="logo-title">Hermes</span>
              <span className="logo-sub">RAG System</span>
            </div>
          </div>
          <button className="sidebar-toggle" onClick={onToggleSidebar}>
            {sidebarOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map(item => (
            <button
              key={item.id}
              className={cn('nav-item', activeTab === item.id ? 'active' : '')}
              onClick={() => onNavigate(item.id)}
            >
              <item.icon size={16} />
              <span className="nav-label">{item.label}</span>
              {activeTab === item.id && <div className="nav-indicator" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-time">
            <span className="time-str">{time.toLocaleTimeString('en-US', { hour12: false })}</span>
            <span className="date-str">{time.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
          </div>
          <div className="sidebar-version">
            <Circle size={8} className="status-dot-sm" />
            <span>v2.0</span>
          </div>
        </div>
      </aside>
    </>
  );
}

// ── Main App ───────────────────────────────────────────────────────────
export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [containers, setContainers] = useState<ContainerStat[]>([]);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [details, setDetails] = useState<SystemDetails | null>(null);
  const [collection, setCollection] = useState<CollectionInfo | null>(null);
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(new Date());

  const fetchAll = useCallback(async () => {
    try {
      const [h, c, d, cs] = await Promise.all([api.getHealth(), api.getCollectionInfo(), api.getDetails(), api.getCacheStats()]);
      setHealth(h); setCollection(c); setDetails(d); setCacheStats(cs);
      try {
        const stats: ContainerStat[] = await api.getDockerStats();
        setContainers(stats);
      } catch {
        setContainers([
          { name: 'hermes_rag_api', cpu: '—', memUsage: '—', memLimit: '—', memPerc: '—', netIO: '—', status: 'running' },
        ]);
      }
    } catch (e) { console.error('Fetch error:', e); }
    finally { setLoading(false); setLastRefresh(new Date()); }
  }, []);

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, 30000);
    return () => clearInterval(interval);
  }, [fetchAll]);

  // Auto-refresh overview
  useEffect(() => {
    if (activeTab === 'overview') {
      const t = setTimeout(fetchAll, 30000);
      return () => clearTimeout(t);
    }
  }, [activeTab, fetchAll]);

  return (
    <div className="app">
      <Sidebar activeTab={activeTab} onNavigate={id => { setActiveTab(id); setSidebarOpen(false); }} sidebarOpen={sidebarOpen} onToggleSidebar={() => setSidebarOpen(v => !v)} />

      <div className="main-content">
        {/* Top bar */}
        <header className="topbar">
          <div className="topbar-left">
            <div className="status-dot-sm" />
            <span className="topbar-status">
              {health?.status === 'ok' ? 'All systems operational' : 'System degraded'}
            </span>
            <span className="topbar-updated">Updated {timeAgo(lastRefresh.toISOString())}</span>
          </div>
          <div className="topbar-right">
            <button className="btn-secondary-sm" onClick={fetchAll} disabled={loading}>
              <RefreshCw size={12} className={loading ? 'spin' : ''} />
              Refresh
            </button>
          </div>
        </header>

        {/* Page content */}
        <div className="content-area">
          {loading && activeTab === 'overview' ? (
            <div className="loading-state">
              <div className="spinner-lg" />
              <span>Connecting to RAG system...</span>
            </div>
          ) : (
<>
              {activeTab === 'overview' && <OverviewPage health={health} details={details} collection={collection} containers={containers} cacheStats={cacheStats} onRefresh={fetchAll} />}
              {activeTab === 'search' && <SearchPage />}
              {activeTab === 'documents' && <DocumentsPage onRefresh={fetchAll} />}
              {activeTab === 'cache' && <CachePage details={details} />}
              {activeTab === 'context' && <ContextPage details={details} />}
              {activeTab === 'config' && <ConfigPage details={details} collection={collection} />}
              {activeTab === 'docker' && <DockerPage containers={containers} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}