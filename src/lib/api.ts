const API_BASE = 'http://localhost:8003';

export interface ContainerStat {
  name: string;
  cpu: string;
  memUsage: string;
  memLimit: string;
  memPerc: string;
  netIO: string;
  status: string;
}

export interface CollectionInfo {
  points_count: number;
  indexed_vectors_count: number;
  optimizer_status: string;
  vector_size: number;
  distance: string;
  segments_count: number;
}

export interface HealthInfo {
  status: string;
  version: string;
  engine: string;
  llm_provider: string;
  llm_model: string;
  embedding_model: string;
  embedding_dim: number;
  vectors_indexed: number;
  features: string[];
}

export interface SystemDetails {
  version: string;
  collection: string;
  cache_collection: string;
  cache_threshold: number;
  cache_ttl_hours: number;
  context_max_tokens: number;
  top_k: number;
  chunk_size: number;
  chunk_overlap: number;
  rerank_top_k: number;
  llm_provider: string;
  llm_model: string;
  system: {
    cpu_count: number;
    total_ram_mb: number;
    available_ram_mb: number;
    disk_free_gb: number;
  };
}

export interface SearchResult {
  id: string;
  score: number;
  text: string;
  source: string;
}

export interface CacheStats {
  in_memory_entries: number;
  qdrant_entries: number;
  threshold: number;
  max_entries: number;
  ttl_hours: number;
  hit_rate: number;
  total_requests: number;
}

export interface ContextStats {
  session_id: string;
  total_messages: number;
  total_tokens: number;
  token_limit: number;
  utilization_pct: number;
  role_breakdown: { user: number; assistant: number; system: number };
  summary_messages: number;
  should_summarize: boolean;
  message_count_threshold: number;
}

export interface QueryResult {
  answer: string;
  sources: SearchResult[];
  question: string;
  retrieved_chunks?: number;
  cache_hit?: boolean;
  cache_source?: string;
  cache_score?: number;
  complexity?: string;
  age_seconds?: number;
  model?: string;
}

// ── Core health & info ───────────────────────────────────────────────

export async function getHealth(): Promise<HealthInfo> {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) throw new Error(`Health check failed: ${res.status}`);
  return res.json();
}

export async function getDetails(): Promise<SystemDetails> {
  const res = await fetch(`${API_BASE}/details`);
  if (!res.ok) throw new Error(`Details failed: ${res.status}`);
  return res.json();
}

export async function getCollectionInfo(): Promise<CollectionInfo> {
  const res = await fetch(`${API_BASE}/chunks`);
  if (!res.ok) throw new Error(`Chunks endpoint failed: ${res.status}`);
  const data = await res.json();
  return {
    points_count: data.total_chunks || 0,
    indexed_vectors_count: data.vectors_indexed || 0,
    optimizer_status: "ok",
    vector_size: 384,
    distance: "InnerProduct",
    segments_count: 1,
  };
}

// ── Search / Query ───────────────────────────────────────────────────

export async function search(query: string, topK = 8): Promise<SearchResult[]> {
  const res = await fetch(`${API_BASE}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, top_k: topK }),
  });
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);
  const data = await res.json();
  return data.results || [];
}

export async function queryRAG(question: string, sessionId = 'default'): Promise<QueryResult> {
  const res = await fetch(`${API_BASE}/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, session_id: sessionId }),
  });
  if (!res.ok) throw new Error(`Query failed: ${res.status}`);
  return res.json();
}

// ── Cache ──────────────────────────────────────────────────────────────

export async function getCacheStats(): Promise<CacheStats> {
  const res = await fetch(`${API_BASE}/cache/stats`);
  if (!res.ok) throw new Error(`Cache stats failed: ${res.status}`);
  return res.json();
}

export async function lookupCache(question: string, threshold = 0.85): Promise<{ cache_hit: boolean; answer?: string; score?: number; source?: string }> {
  const res = await fetch(`${API_BASE}/cache/lookup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, threshold }),
  });
  if (!res.ok) throw new Error(`Cache lookup failed: ${res.status}`);
  return res.json();
}

export async function clearCache(): Promise<{ status: string; message: string }> {
  const res = await fetch(`${API_BASE}/cache/clear`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Cache clear failed: ${res.status}`);
  return res.json();
}

// ── Context ────────────────────────────────────────────────────────────

export async function getContextStats(sessionId = 'default'): Promise<ContextStats> {
  const res = await fetch(`${API_BASE}/context/stats?session_id=${sessionId}`);
  if (!res.ok) throw new Error(`Context stats failed: ${res.status}`);
  return res.json();
}

export async function getContextHistory(sessionId = 'default', limit = 50): Promise<{ messages: any[]; total: number }> {
  const res = await fetch(`${API_BASE}/context/history?session_id=${sessionId}&limit=${limit}`);
  if (!res.ok) throw new Error(`Context history failed: ${res.status}`);
  return res.json();
}

export async function summarizeContext(sessionId = 'default', force = false): Promise<{ status: string; summary: string; messages_summarized: number; tokens_saved: number }> {
  const res = await fetch(`${API_BASE}/context/summarize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, force }),
  });
  if (!res.ok) throw new Error(`Summarize failed: ${res.status}`);
  return res.json();
}

export async function clearContext(sessionId = 'default'): Promise<{ status: string; cleared: number }> {
  const res = await fetch(`${API_BASE}/context/clear?session_id=${sessionId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Context clear failed: ${res.status}`);
  return res.json();
}

// ── Docker & System ────────────────────────────────────────────────────

export async function getDockerStats(): Promise<ContainerStat[]> {
  const res = await fetch(`${API_BASE}/docker-stats`);
  if (!res.ok) throw new Error(`Stats failed: ${res.status}`);
  return res.json();
}

export async function getInfo(): Promise<{ framework: string; python_version: string; version: string; features: string[] }> {
  const res = await fetch(`${API_BASE}/info`);
  if (!res.ok) throw new Error(`Info failed: ${res.status}`);
  return res.json();
}

// ── Ingest ─────────────────────────────────────────────────────────────

export async function ingestText(text: string, source = 'dashboard'): Promise<{ status: string; chunks_created: number }> {
  const res = await fetch(`${API_BASE}/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, metadata: { source } }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Unknown error' }));
    throw new Error(err.detail || `Ingest failed: ${res.status}`);
  }
  return res.json();
}

// ── Collection ─────────────────────────────────────────────────────────

export async function getChunks(limit = 100): Promise<{ documents: { title: string; count: number }[]; total_chunks: number }> {
  const res = await fetch(`${API_BASE}/chunks?limit=${limit}`);
  if (!res.ok) throw new Error(`Chunks failed: ${res.status}`);
  return res.json();
}

export interface ChunkInfo {
  id: string;
  text: string;
  chunk_index: number;
  metadata: Record<string, any>;
}

export interface DocumentGroup {
  title: string;
  count: number;
  chunks: ChunkInfo[];
}

export interface ChunkListResponse {
  documents: DocumentGroup[];
  total_chunks: number;
}

// ── Document / Chunk Management ────────────────────────────────────────

export async function getAllChunks(limit = 100): Promise<ChunkListResponse> {
  const res = await fetch(`${API_BASE}/chunks?limit=${limit}`);
  if (!res.ok) throw new Error(`Chunks failed: ${res.status}`);
  return res.json();
}

export async function deleteChunk(chunkId: string): Promise<{ status: string; deleted: boolean }> {
  const res = await fetch(`${API_BASE}/chunks/${encodeURIComponent(chunkId)}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Unknown error' }));
    throw new Error(err.detail || `Delete chunk failed: ${res.status}`);
  }
  return res.json();
}

export async function deleteAllChunks(): Promise<{ status: string; deleted_count: number }> {
  const res = await fetch(`${API_BASE}/chunks/delete_all`, { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Unknown error' }));
    throw new Error(err.detail || `Delete all chunks failed: ${res.status}`);
  }
  return res.json();
}

export async function deleteDocument(documentName: string): Promise<{ status: string; deleted_count: number }> {
  const res = await fetch(`${API_BASE}/documents/${encodeURIComponent(documentName)}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Unknown error' }));
    throw new Error(err.detail || `Delete document failed: ${res.status}`);
  }
  return res.json();
}

export async function ingestBatch(files: { name: string; text: string }[]): Promise<{ status: string; total_chunks: number; documents_processed: number }> {
  const res = await fetch(`${API_BASE}/ingest/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Unknown error' }));
    throw new Error(err.detail || `Batch ingest failed: ${res.status}`);
  }
  return res.json();
}