import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AnswerSource,
  DocumentChunk,
  DocumentPage,
  EvalCaseResult,
  EvalSuiteSummary,
  EvalTestCase,
  IngestionJob,
  PipelineRuntimeInfo,
  QueryLatency,
  QueryLogEntry,
  RbacFilterStats,
  RerankerProvider,
  RetrievalMode,
  RetrievedChunk,
  SemanticCacheEntry,
  StoredDocument,
  StructuredCitationResponse,
  UserRole,
} from '../src/types/rag.ts';
import { DEFAULT_EVAL_CASES, ORGANIZATIONS, SEED_DOCUMENTS } from './corpus.ts';
import {
  GENERATION_MODEL,
  RbacHybridRetriever,
  answerGeneralKnowledgeQuery,
  estimateTokens,
  getActiveRerankerProvider,
  runLangChainRetrievalPipeline,
  splitDocumentWithLangChain,
  synthesizeStructuredCitations,
} from './langchainRetrieval.ts';

const EMBEDDING_MODEL = 'gemini-embedding-2';
const SEMANTIC_CACHE_THRESHOLD = 0.95;

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have',
  'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'to', 'was', 'were',
  'will', 'with', 'what', 'which', 'who', 'when', 'where', 'how', 'does', 'do',
  'can', 'should', 'would', 'could', 'this', 'these', 'those', 'their', 'there',
  'any', 'all', 'not', 'but', 'if', 'into', 'than', 'then', 'about', 'after',
  'before', 'under', 'over', 'between', 'must', 'may',
]);

interface InternalCacheEntry extends SemanticCacheEntry {
  queryVector: number[];
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add a valid Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET');
      if (!isRetryable || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt - 1)));
    }
  }
  throw lastError;
}

/**
 * Technical tokenizer that preserves exact clinical codes (CODE-SEP-1, PX-OVRD-77, BG-991),
 * drug dosages (25 mg/kg), and hyphenated compound tokens while also indexing sub-parts.
 */
export function tokenize(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\-_.\/]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const tokens: string[] = [];
  for (const raw of rawTokens) {
    const cleaned = raw.replace(/^[\-_.\/]+|[\-_.\/]+$/g, '');
    if (!cleaned || cleaned.length < 2) continue;
    if (!STOP_WORDS.has(cleaned)) {
      tokens.push(cleaned);
    }
    if (cleaned.includes('-') || cleaned.includes('/')) {
      const parts = cleaned
        .split(/[\-\/]+/)
        .filter((p) => p.length >= 2 && !STOP_WORDS.has(p));
      for (const part of parts) {
        if (part !== cleaned) tokens.push(part);
      }
    }
  }
  return tokens;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

class MultiTenantRagEngine {
  private documents: Map<string, StoredDocument> = new Map();
  private chunks: DocumentChunk[] = [];
  private jobs: IngestionJob[] = [];
  private semanticCache: InternalCacheEntry[] = [];
  private queryLogs: QueryLogEntry[] = [];
  private evalCases: EvalTestCase[] = [...DEFAULT_EVAL_CASES];
  private lastEvalSummary: EvalSuiteSummary | null = null;
  private embeddingLock: Promise<void> | null = null;
  private initPromise: Promise<void>;

  constructor() {
    this.initPromise = this.seedInitialCorpus();
  }

  public async ensureReady(): Promise<void> {
    await this.initPromise;
  }

  private async seedInitialCorpus(): Promise<void> {
    for (const seed of SEED_DOCUMENTS) {
      const docChunks = await splitDocumentWithLangChain(
        seed,
        seed.chunkSizeTokens,
        seed.overlapPercent
      );
      const stored: StoredDocument = {
        ...seed,
        chunkCount: docChunks.length,
        embeddedCount: 0,
      };
      this.documents.set(stored.id, stored);
      this.chunks.push(...docChunks);
    }
  }

  public getPipelineRuntimeInfo(): PipelineRuntimeInfo {
    return {
      retrievalFramework: 'LangChain.js (BaseRetriever + RunnableSequence)',
      textSplitter: 'RecursiveCharacterTextSplitter',
      embeddingModel: EMBEDDING_MODEL,
      generationModel: GENERATION_MODEL,
      activeReranker: getActiveRerankerProvider(),
      citationFormat: 'Gemini Structured JSON Schema',
    };
  }

  public getOrganizations() {
    return ORGANIZATIONS;
  }

  public getDocuments(orgId?: string): StoredDocument[] {
    const all = Array.from(this.documents.values());
    const filtered = orgId ? all.filter((d) => d.orgId === orgId) : all;
    return filtered.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  }

  public getDocumentById(docId: string): StoredDocument | undefined {
    return this.documents.get(docId);
  }

  public getChunksForDocument(docId: string): Omit<DocumentChunk, 'embedding'>[] {
    return this.chunks
      .filter((c) => c.docId === docId)
      .map(({ embedding: _emb, ...rest }) => rest);
  }

  public updateDocumentRoles(docId: string, allowedRoles: UserRole[]): StoredDocument | null {
    const doc = this.documents.get(docId);
    if (!doc) return null;
    doc.allowedRoles = allowedRoles;
    for (const chunk of this.chunks) {
      if (chunk.docId === docId) {
        chunk.allowedRoles = [...allowedRoles];
      }
    }
    this.semanticCache = this.semanticCache.filter((c) => c.orgId !== doc.orgId);
    return doc;
  }

  public deleteDocument(docId: string): boolean {
    const doc = this.documents.get(docId);
    if (!doc) return false;
    this.documents.delete(docId);
    this.chunks = this.chunks.filter((c) => c.docId !== docId);
    this.semanticCache = this.semanticCache.filter((c) => c.orgId !== doc.orgId);
    return true;
  }

  public getJobs(): IngestionJob[] {
    return [...this.jobs].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  public getCacheEntries(orgId?: string): SemanticCacheEntry[] {
    const entries = orgId
      ? this.semanticCache.filter((c) => c.orgId === orgId)
      : this.semanticCache;
    return entries.map(({ queryVector: _qv, ...rest }) => rest);
  }

  public clearCache(orgId?: string): number {
    const before = this.semanticCache.length;
    if (orgId) {
      this.semanticCache = this.semanticCache.filter((c) => c.orgId !== orgId);
    } else {
      this.semanticCache = [];
    }
    return before - this.semanticCache.length;
  }

  public getQueryLogs(orgId?: string): QueryLogEntry[] {
    const logs = orgId ? this.queryLogs.filter((l) => l.orgId === orgId) : this.queryLogs;
    return [...logs].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  public setLogFeedback(logId: string, feedback: 'up' | 'down' | null): QueryLogEntry | null {
    const log = this.queryLogs.find((l) => l.id === logId);
    if (!log) return null;
    log.feedback = feedback;
    return log;
  }

  public getEvalCases(orgId?: string): EvalTestCase[] {
    return orgId ? this.evalCases.filter((e) => e.orgId === orgId) : [...this.evalCases];
  }

  public addEvalCase(testCase: Omit<EvalTestCase, 'id'>): EvalTestCase {
    const created: EvalTestCase = {
      ...testCase,
      id: `eval_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    this.evalCases.push(created);
    return created;
  }

  public getLastEvalSummary(): EvalSuiteSummary | null {
    return this.lastEvalSummary;
  }

  public getWorkspaceStats(orgId: string, role: UserRole) {
    const tenantDocs = this.getDocuments(orgId);
    const authorizedDocs = tenantDocs.filter((d) => d.allowedRoles.includes(role));
    const rbacStats = this.computeRbacStats(orgId, role);
    const embeddedChunks = this.chunks.filter((c) => c.embedding && c.embedding.length > 0).length;
    return {
      totalDocuments: tenantDocs.length,
      authorizedDocuments: authorizedDocs.length,
      restrictedDocuments: tenantDocs.length - authorizedDocs.length,
      totalChunks: rbacStats.tenantChunks,
      authorizedChunks: rbacStats.authorizedChunks,
      embeddedChunks,
      totalCorpusChunks: this.chunks.length,
      cacheSize: this.semanticCache.filter((c) => c.orgId === orgId).length,
      queryCount: this.queryLogs.filter((l) => l.orgId === orgId).length,
    };
  }

  public async embedTexts(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const ai = getAiClient();
    const results: number[][] = new Array(texts.length);
    const concurrency = 6;

    for (let i = 0; i < texts.length; i += concurrency) {
      const slice = texts.slice(i, i + concurrency);
      await Promise.all(
        slice.map(async (text, offset) => {
          const response = await withRetry(() =>
            ai.models.embedContent({
              model: EMBEDDING_MODEL,
              contents: text,
            })
          );
          const vals =
            response.embeddings?.[0]?.values ??
            (response as { embedding?: { values?: number[] } }).embedding?.values;
          if (!vals || vals.length === 0) {
            throw new Error(
              `Embedding service returned an empty vector for item ${i + offset + 1}.`
            );
          }
          results[i + offset] = vals;
        })
      );
    }
    return results;
  }

  public async ensureCorpusEmbedded(): Promise<void> {
    await this.ensureReady();
    const pending = this.chunks.filter((c) => !c.embedding || c.embedding.length === 0);
    if (pending.length === 0) return;

    if (this.embeddingLock) {
      await this.embeddingLock;
      return;
    }

    this.embeddingLock = (async () => {
      try {
        const texts = pending.map(
          (c) => `[${c.docCode}] ${c.docTitle} — ${c.sectionTitle}\n${c.text}`
        );
        const vectors = await this.embedTexts(texts);
        for (let i = 0; i < pending.length; i++) {
          pending[i].embedding = vectors[i];
        }
        for (const doc of this.documents.values()) {
          doc.embeddedCount = this.chunks.filter(
            (c) => c.docId === doc.id && c.embedding && c.embedding.length > 0
          ).length;
        }
      } finally {
        this.embeddingLock = null;
      }
    })();

    await this.embeddingLock;
  }

  public computeRbacStats(orgId: string, role: UserRole): RbacFilterStats {
    const totalCorpusChunks = this.chunks.length;
    const tenantChunks = this.chunks.filter((c) => c.orgId === orgId);
    const authorizedChunks = tenantChunks.filter((c) => c.allowedRoles.includes(role));
    return {
      totalCorpusChunks,
      tenantChunks: tenantChunks.length,
      authorizedChunks: authorizedChunks.length,
      blockedByTenant: totalCorpusChunks - tenantChunks.length,
      blockedByRole: tenantChunks.length - authorizedChunks.length,
      orgId,
      role,
    };
  }

  private scoreBm25(
    query: string,
    authorizedChunks: DocumentChunk[]
  ): Map<string, { score: number; matchedTerms: string[] }> {
    const queryTerms = Array.from(new Set(tokenize(query)));
    const result = new Map<string, { score: number; matchedTerms: string[] }>();
    if (queryTerms.length === 0 || authorizedChunks.length === 0) return result;

    const k1 = 1.5;
    const b = 0.75;
    const N = authorizedChunks.length;

    const docTokens = authorizedChunks.map((c) =>
      tokenize(`${c.docCode} ${c.docTitle} ${c.sectionTitle} ${c.text}`)
    );
    const avgDocLen =
      docTokens.reduce((sum, toks) => sum + toks.length, 0) / Math.max(1, N);

    const dfMap = new Map<string, number>();
    for (const term of queryTerms) {
      let df = 0;
      for (const toks of docTokens) {
        if (toks.includes(term)) df++;
      }
      dfMap.set(term, df);
    }

    for (let i = 0; i < authorizedChunks.length; i++) {
      const chunk = authorizedChunks[i];
      const toks = docTokens[i];
      const docLen = toks.length || 1;
      const tfMap = new Map<string, number>();
      for (const t of toks) {
        tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
      }

      let score = 0;
      const matchedTerms: string[] = [];

      for (const term of queryTerms) {
        const tf = tfMap.get(term) ?? 0;
        if (tf === 0) continue;
        matchedTerms.push(term);
        const df = dfMap.get(term) ?? 0;
        const idf = Math.log((N - df + 0.5) / (df + 0.5) + 1);
        const tfNorm = (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (docLen / avgDocLen)));
        score += idf * tfNorm;
      }

      result.set(chunk.id, { score, matchedTerms });
    }

    return result;
  }

  /**
   * Stage-1 RBAC-filtered parallel Dense + BM25 + RRF candidate generator
   * invoked directly by the LangChain RbacHybridRetriever BaseRetriever.
   */
  private scoreStage1AuthorizedCandidates(params: {
    query: string;
    orgId: string;
    role: UserRole;
    mode: RetrievalMode;
    stage1Limit: number;
    queryVector: number[];
  }) {
    const rbacStats = this.computeRbacStats(params.orgId, params.role);
    const authorized = this.chunks.filter(
      (c) => c.orgId === params.orgId && c.allowedRoles.includes(params.role)
    );

    if (authorized.length === 0) {
      return { candidates: [], rbacStats };
    }

    const bm25Map = this.scoreBm25(params.query, authorized);
    const scored = authorized.map((chunk) => {
      const denseScore = chunk.embedding
        ? cosineSimilarity(params.queryVector, chunk.embedding)
        : 0;
      const bm25Entry = bm25Map.get(chunk.id) ?? { score: 0, matchedTerms: [] };
      return {
        chunk,
        denseScore,
        bm25Score: bm25Entry.score,
        matchedTerms: bm25Entry.matchedTerms,
      };
    });

    const byDense = [...scored].sort((a, b) => b.denseScore - a.denseScore);
    const byBm25 = [...scored].sort((a, b) => b.bm25Score - a.bm25Score);

    const denseRankMap = new Map<string, number>();
    byDense.forEach((item, idx) => denseRankMap.set(item.chunk.id, idx + 1));

    const bm25RankMap = new Map<string, number>();
    byBm25.forEach((item, idx) => bm25RankMap.set(item.chunk.id, idx + 1));

    const rrfK = 60;
    const enriched = scored.map((item) => {
      const dRank = denseRankMap.get(item.chunk.id) ?? authorized.length;
      const bRank = bm25RankMap.get(item.chunk.id) ?? authorized.length;
      const bm25RrfPart = item.bm25Score > 0 ? 1 / (rrfK + bRank) : 0;
      const denseRrfPart = 1 / (rrfK + dRank);
      const rrfScore = 0.58 * denseRrfPart + 0.42 * bm25RrfPart;
      return { ...item, rrfScore };
    });

    let ordered = enriched;
    if (params.mode === 'dense') {
      ordered = [...enriched].sort((a, b) => b.denseScore - a.denseScore);
    } else if (params.mode === 'bm25') {
      ordered = [...enriched].sort((a, b) => b.bm25Score - a.bm25Score);
    } else {
      ordered = [...enriched].sort((a, b) => b.rrfScore - a.rrfScore);
    }

    const candidates = ordered.slice(0, params.stage1Limit).map((item, idx) => ({
      ...item,
      stage1Rank: idx + 1,
    }));

    return { candidates, rbacStats };
  }

  /**
   * Executes the full LangChain RunnableSequence:
   * Stage 1: RbacHybridRetriever (BaseRetriever) -> Stage 2: Cross-Encoder Reranker (Cohere / Gemini)
   */
  public async retrieve(params: {
    query: string;
    orgId: string;
    role: UserRole;
    mode: RetrievalMode;
    topK?: number;
    stage1Limit?: number;
    queryVector?: number[];
  }): Promise<{
    chunks: RetrievedChunk[];
    rbacStats: RbacFilterStats;
    queryVector: number[];
    embedMs: number;
    retrieveMs: number;
    rerankMs: number;
    rerankerProvider: RerankerProvider;
  }> {
    const topK = params.topK ?? 5;
    const stage1Limit = params.stage1Limit ?? 20;

    const embedStart = performance.now();
    await this.ensureCorpusEmbedded();
    const queryVector =
      params.queryVector ?? (await this.embedTexts([params.query]))[0];
    const embedMs = Math.round(performance.now() - embedStart);

    const retriever = new RbacHybridRetriever({
      orgId: params.orgId,
      role: params.role,
      mode: params.mode,
      stage1Limit,
      queryVector,
      getAuthorizedAndScore: (args) => this.scoreStage1AuthorizedCandidates(args),
    });

    const { chunks, rerankMs, rerankerProvider } =
      await runLangChainRetrievalPipeline({
        query: params.query,
        retriever,
        mode: params.mode,
        topK,
        getAi: getAiClient,
        withRetry,
      });

    const rbacStats =
      retriever.lastRbacStats ?? this.computeRbacStats(params.orgId, params.role);

    return {
      chunks,
      rbacStats,
      queryVector,
      embedMs,
      retrieveMs: retriever.lastRetrieveMs,
      rerankMs,
      rerankerProvider,
    };
  }

  /**
   * RBAC Restricted-Document Guardrail (Score-Only, Zero Content Leakage):
   * Checks whether a query specifically targets documents inside the user's tenant
   * that are restricted from their current role. Restricted text is NEVER passed to the LLM.
   */
  private isTargetingRestrictedTenantDocs(
    query: string,
    queryVector: number[],
    orgId: string,
    role: UserRole
  ): boolean {
    const restricted = this.chunks.filter(
      (c) => c.orgId === orgId && !c.allowedRoles.includes(role)
    );
    if (restricted.length === 0) return false;

    const bm25Restricted = this.scoreBm25(query, restricted);
    let maxDense = 0;
    let maxBm25 = 0;

    for (const chunk of restricted) {
      const dense = chunk.embedding ? cosineSimilarity(queryVector, chunk.embedding) : 0;
      if (dense > maxDense) maxDense = dense;
      const bm25 = bm25Restricted.get(chunk.id)?.score ?? 0;
      if (bm25 > maxBm25) maxBm25 = bm25;
    }

    return maxDense >= 0.72 || maxBm25 >= 3.0;
  }

  public findSemanticCacheHit(
    queryVector: number[],
    orgId: string,
    role: UserRole,
    retrievalMode: RetrievalMode,
    allowGeneralFallback: boolean
  ): { entry: InternalCacheEntry; similarity: number } | null {
    let best: { entry: InternalCacheEntry; similarity: number } | null = null;
    for (const entry of this.semanticCache) {
      if (
        entry.orgId !== orgId ||
        entry.role !== role ||
        entry.retrievalMode !== retrievalMode ||
        Boolean(entry.allowGeneralFallback) !== allowGeneralFallback
      ) {
        continue;
      }
      const sim = cosineSimilarity(queryVector, entry.queryVector);
      if (sim >= SEMANTIC_CACHE_THRESHOLD && (!best || sim > best.similarity)) {
        best = { entry, similarity: sim };
      }
    }
    if (best) {
      best.entry.hitCount += 1;
      best.entry.lastHitAt = new Date().toISOString();
    }
    return best;
  }

  /**
   * Executes full Adaptive RAG pipeline over SSE:
   * 1) Document-level RBAC + LangChain Hybrid Retriever + Cross-Encoder Reranker
   * 2) Grounded Structured JSON Citations if authorized documents support the query
   * 3) Strict RBAC Refusal if the query targets restricted tenant documents
   * 4) General AI Knowledge Fallback for everyday/human questions outside uploaded SOPs
   */
  public async streamGroundedQuery(params: {
    query: string;
    orgId: string;
    role: UserRole;
    mode: RetrievalMode;
    useSemanticCache: boolean;
    allowGeneralFallback?: boolean;
    topK?: number;
    onEvent: (event: string, data: unknown) => void;
  }): Promise<void> {
    const totalStart = performance.now();
    const org = ORGANIZATIONS.find((o) => o.id === params.orgId);
    const orgName = org?.name ?? params.orgId;
    const topK = params.topK ?? 5;
    const allowGeneralFallback = params.allowGeneralFallback !== false;

    params.onEvent('stage', { label: 'Embedding query with gemini-embedding-2...' });
    const embedStart = performance.now();
    await this.ensureCorpusEmbedded();
    const [queryVector] = await this.embedTexts([params.query]);
    const embedMs = Math.round(performance.now() - embedStart);

    // Step 2: Check RBAC-scoped Semantic Cache (cosine similarity >= 0.95)
    if (params.useSemanticCache) {
      const hit = this.findSemanticCacheHit(
        queryVector,
        params.orgId,
        params.role,
        params.mode,
        allowGeneralFallback
      );
      if (hit) {
        const latency: QueryLatency = {
          embedMs,
          retrieveMs: 0,
          rerankMs: 0,
          generateMs: 0,
          totalMs: Math.round(performance.now() - totalStart),
        };
        const cachedSource: AnswerSource =
          hit.entry.answerSource ??
          (hit.entry.citations.length > 0 ? 'grounded_rag' : 'rbac_refusal');

        params.onEvent('retrieval', {
          citations: hit.entry.citations,
          rbacStats: hit.entry.rbacStats,
          rerankerProvider: hit.entry.rerankerProvider,
          answerSource: cachedSource,
          cacheHit: true,
          cacheSimilarity: Number(hit.similarity.toFixed(4)),
          cachedQuery: hit.entry.query,
        });

        if (hit.entry.structuredOutput) {
          params.onEvent('structured', {
            structuredOutput: hit.entry.structuredOutput,
          });
        }
        params.onEvent('token', { text: hit.entry.answer });

        const refused = cachedSource === 'rbac_refusal';

        const logEntry: QueryLogEntry = {
          id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          orgId: params.orgId,
          orgName,
          role: params.role,
          query: params.query,
          retrievalMode: params.mode,
          rerankerProvider: hit.entry.rerankerProvider,
          answerSource: cachedSource,
          cacheHit: true,
          cacheSimilarity: Number(hit.similarity.toFixed(4)),
          latency,
          promptTokens: 0,
          completionTokens: 0,
          rbacStats: hit.entry.rbacStats,
          citationCount: hit.entry.citations.length,
          verifiedClaimCount: hit.entry.structuredOutput?.claims.length ?? 0,
          topSourceTitle: hit.entry.citations[0]?.docTitle ?? null,
          refused,
          feedback: null,
        };
        this.queryLogs.unshift(logEntry);
        if (this.queryLogs.length > 100) this.queryLogs.pop();

        params.onEvent('done', {
          logId: logEntry.id,
          latency,
          promptTokens: 0,
          completionTokens: 0,
          rerankerProvider: hit.entry.rerankerProvider,
          answerSource: cachedSource,
          cacheHit: true,
          cacheSimilarity: Number(hit.similarity.toFixed(4)),
          refused,
        });
        return;
      }
    }

    // Step 3: LangChain RunnableSequence (RbacHybridRetriever -> Cross-Encoder Reranker)
    params.onEvent('stage', {
      label:
        params.mode === 'hybrid_rerank'
          ? `Running LangChain RBAC Hybrid Retriever + Cross-Encoder (${getActiveRerankerProvider() === 'cohere_rerank_v3.5' ? 'Cohere v3.5' : 'Gemini'})...`
          : 'Running LangChain RBAC Hybrid Retriever...',
    });

    const retrieval = await this.retrieve({
      query: params.query,
      orgId: params.orgId,
      role: params.role,
      mode: params.mode,
      topK,
      queryVector,
    });

    const evidenceChunks =
      params.mode === 'hybrid_rerank'
        ? retrieval.chunks.filter((c) => (c.rerankScore ?? 0) >= 0.25)
        : retrieval.chunks.filter((c) => c.denseScore >= 0.48 || c.bm25Score > 0);

    let finalCitations = evidenceChunks.map((c, idx) => ({
      ...c,
      citationIndex: idx + 1,
    }));

    params.onEvent('retrieval', {
      citations: finalCitations,
      rbacStats: retrieval.rbacStats,
      rerankerProvider: retrieval.rerankerProvider,
      cacheHit: false,
      cacheSimilarity: null,
    });

    // Step 4: Adaptive Grounded Synthesis -> RBAC Guardrail -> General AI Fallback
    const genStart = performance.now();
    const ai = getAiClient();
    let fullAnswer = '';
    let structuredOutput: StructuredCitationResponse | null = null;
    let answerSource: AnswerSource = 'grounded_rag';
    let promptTokens = 0;
    let completionTokens = 0;

    if (finalCitations.length > 0) {
      params.onEvent('stage', {
        label: 'Synthesizing grounded claims via Gemini Structured JSON Schema...',
      });
      const synth = await synthesizeStructuredCitations({
        ai,
        withRetry,
        query: params.query,
        orgName,
        role: params.role,
        citations: finalCitations,
      });
      promptTokens += synth.promptTokens;
      completionTokens += synth.completionTokens;

      if (synth.structured.supported) {
        structuredOutput = { ...synth.structured, answerSource: 'grounded_rag' };
        fullAnswer = synth.renderedMarkdown;
        answerSource = 'grounded_rag';
      }
    }

    // If authorized docs did not support an answer, evaluate RBAC Restricted Guardrail vs General AI Fallback
    if (!fullAnswer) {
      const targetsRestricted = this.isTargetingRestrictedTenantDocs(
        params.query,
        queryVector,
        params.orgId,
        params.role
      );

      if (targetsRestricted || !allowGeneralFallback) {
        answerSource = 'rbac_refusal';
        finalCitations = [];
        params.onEvent('retrieval', {
          citations: [],
          rbacStats: retrieval.rbacStats,
          rerankerProvider: retrieval.rerankerProvider,
          answerSource,
          cacheHit: false,
          cacheSimilarity: null,
        });

        const refusalReason = targetsRestricted
          ? `This query matches restricted organization documents inside ${orgName} that are blocked for role ${params.role} (${retrieval.rbacStats.blockedByRole} chunks filtered pre-retrieval).`
          : `Strict Documents-Only mode is enabled and no passages accessible to role ${params.role} matched this query.`;

        structuredOutput = {
          supported: false,
          answerSource: 'rbac_refusal',
          answerSummary: `I cannot verify this from the uploaded documents accessible to your current role (${params.role}).`,
          claims: [],
          refusalReason,
        };
        fullAnswer = `${structuredOutput.answerSummary} ${refusalReason}`;
      } else {
        // Safe everyday/human question outside uploaded SOPs -> General AI Knowledge Fallback
        answerSource = 'general_knowledge';
        finalCitations = [];
        params.onEvent('retrieval', {
          citations: [],
          rbacStats: retrieval.rbacStats,
          rerankerProvider: retrieval.rerankerProvider,
          answerSource,
          cacheHit: false,
          cacheSimilarity: null,
        });
        params.onEvent('stage', {
          label: 'No matching internal SOPs — answering with General AI Knowledge...',
        });

        const general = await answerGeneralKnowledgeQuery({
          ai,
          withRetry,
          query: params.query,
        });
        fullAnswer = general.answer;
        promptTokens += general.promptTokens;
        completionTokens += general.completionTokens;
        structuredOutput = null;
      }
    }

    if (structuredOutput) {
      params.onEvent('structured', { structuredOutput });
    }

    // Stream response smoothly over SSE
    const words = fullAnswer.split(/(\s+)/);
    const chunkStep = 5;
    for (let i = 0; i < words.length; i += chunkStep) {
      const piece = words.slice(i, i + chunkStep).join('');
      if (piece) {
        params.onEvent('token', { text: piece });
        await new Promise((r) => setTimeout(r, 10));
      }
    }

    const generateMs = Math.round(performance.now() - genStart);
    const totalMs = Math.round(performance.now() - totalStart);

    const latency: QueryLatency = {
      embedMs,
      retrieveMs: retrieval.retrieveMs,
      rerankMs: retrieval.rerankMs,
      generateMs,
      totalMs,
    };

    const refused = answerSource === 'rbac_refusal';

    if (params.useSemanticCache && fullAnswer.trim().length > 0) {
      const now = new Date().toISOString();
      this.semanticCache.unshift({
        id: `cache_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        orgId: params.orgId,
        role: params.role,
        retrievalMode: params.mode,
        rerankerProvider: retrieval.rerankerProvider,
        answerSource,
        allowGeneralFallback,
        query: params.query,
        queryVector,
        answer: fullAnswer,
        structuredOutput,
        citations: finalCitations,
        rbacStats: retrieval.rbacStats,
        promptTokens,
        completionTokens,
        createdAt: now,
        lastHitAt: now,
        hitCount: 0,
      });
      if (this.semanticCache.length > 60) {
        this.semanticCache.pop();
      }
    }

    const logEntry: QueryLogEntry = {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      orgId: params.orgId,
      orgName,
      role: params.role,
      query: params.query,
      retrievalMode: params.mode,
      rerankerProvider: retrieval.rerankerProvider,
      answerSource,
      cacheHit: false,
      cacheSimilarity: null,
      latency,
      promptTokens,
      completionTokens,
      rbacStats: retrieval.rbacStats,
      citationCount: finalCitations.length,
      verifiedClaimCount: structuredOutput?.claims.length ?? 0,
      topSourceTitle: finalCitations[0]?.docTitle ?? null,
      refused,
      feedback: null,
    };
    this.queryLogs.unshift(logEntry);
    if (this.queryLogs.length > 100) this.queryLogs.pop();

    params.onEvent('done', {
      logId: logEntry.id,
      latency,
      promptTokens,
      completionTokens,
      rerankerProvider: retrieval.rerankerProvider,
      answerSource,
      cacheHit: false,
      cacheSimilarity: null,
      refused,
    });
  }

  /**
   * Isolated General AI Knowledge stream for Guests and Pending-Approval users.
   * Never queries or accesses any internal tenant documents or vector embeddings.
   */
  public async streamGuestQuery(params: {
    query: string;
    onEvent: (event: string, data: unknown) => void;
  }): Promise<void> {
    const start = performance.now();
    params.onEvent('stage', {
      label: 'Answering via General AI Health & Knowledge Assistant...',
    });

    const ai = getAiClient();
    const general = await answerGeneralKnowledgeQuery({
      ai,
      withRetry,
      query: params.query,
    });

    const words = general.answer.split(/(\s+)/);
    const chunkStep = 5;
    for (let i = 0; i < words.length; i += chunkStep) {
      const piece = words.slice(i, i + chunkStep).join('');
      if (piece) {
        params.onEvent('token', { text: piece });
        await new Promise((r) => setTimeout(r, 10));
      }
    }

    const totalMs = Math.round(performance.now() - start);
    params.onEvent('done', {
      latency: {
        embedMs: 0,
        retrieveMs: 0,
        rerankMs: 0,
        generateMs: totalMs,
        totalMs,
      },
      promptTokens: general.promptTokens,
      completionTokens: general.completionTokens,
      answerSource: 'general_knowledge',
    });
  }

  public enqueueDocumentIngestion(input: {
    title: string;
    code: string;
    category: string;
    orgId: string;
    allowedRoles: UserRole[];
    fileName: string;
    mimeType: string;
    uploadedBy: string;
    chunkSizeTokens: number;
    overlapPercent: number;
    rawText?: string;
    pdfBase64?: string;
  }): IngestionJob {
    const docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const job: IngestionJob = {
      id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      docId,
      fileName: input.fileName,
      docTitle: input.title,
      orgId: input.orgId,
      allowedRoles: [...input.allowedRoles],
      stage: 'queued',
      progressPercent: 5,
      totalChunks: 0,
      embeddedChunks: 0,
      startedAt: new Date().toISOString(),
    };
    this.jobs.unshift(job);
    if (this.jobs.length > 40) this.jobs.pop();

    void this.runIngestionWorker(job, input);
    return job;
  }

  private async runIngestionWorker(
    job: IngestionJob,
    input: {
      title: string;
      code: string;
      category: string;
      orgId: string;
      allowedRoles: UserRole[];
      fileName: string;
      mimeType: string;
      uploadedBy: string;
      chunkSizeTokens: number;
      overlapPercent: number;
      rawText?: string;
      pdfBase64?: string;
    }
  ): Promise<void> {
    try {
      await this.ensureReady();
      job.stage = 'extracting';
      job.progressPercent = 18;

      let pages: DocumentPage[] = [];

      if (input.pdfBase64 && input.mimeType === 'application/pdf') {
        const ai = getAiClient();
        const extractionResponse = await withRetry(() =>
          ai.models.generateContent({
            model: GENERATION_MODEL,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: input.pdfBase64!,
                  },
                },
                {
                  text: 'Extract the full text of this PDF page-by-page preserving headings, tables (as markdown), codes, and exact numeric values. Return JSON matching the schema.',
                },
              ],
            },
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  pages: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        pageNumber: { type: Type.INTEGER },
                        heading: { type: Type.STRING },
                        content: { type: Type.STRING },
                      },
                      required: ['pageNumber', 'heading', 'content'],
                    },
                  },
                },
                required: ['pages'],
              },
            },
          })
        );
        const parsed = JSON.parse((extractionResponse.text ?? '{"pages":[]}').trim()) as {
          pages: DocumentPage[];
        };
        pages =
          parsed.pages.length > 0
            ? parsed.pages
            : [{ pageNumber: 1, heading: input.title, content: 'No extractable text found.' }];
      } else {
        const text = (input.rawText ?? '').trim();
        if (!text) {
          throw new Error('Document content is empty.');
        }
        const rawSections = text
          .split(/\f|\n---+\n/)
          .map((s) => s.trim())
          .filter(Boolean);

        if (rawSections.length > 1) {
          pages = rawSections.map((sec, idx) => {
            const firstLine = sec.split('\n')[0].replace(/^#+\s*/, '').trim();
            return {
              pageNumber: idx + 1,
              heading: firstLine.slice(0, 90) || `Section ${idx + 1}`,
              content: sec,
            };
          });
        } else {
          const byHeading = text
            .split(/(?=^#{1,2}\s)/m)
            .map((s) => s.trim())
            .filter(Boolean);
          if (byHeading.length > 1) {
            pages = byHeading.map((sec, idx) => {
              const firstLine = sec.split('\n')[0].replace(/^#+\s*/, '').trim();
              return {
                pageNumber: idx + 1,
                heading: firstLine.slice(0, 90) || `Section ${idx + 1}`,
                content: sec,
              };
            });
          } else {
            pages = [{ pageNumber: 1, heading: input.title, content: text }];
          }
        }
      }

      // Stage 2: LangChain RecursiveCharacterTextSplitter Chunking
      job.stage = 'chunking';
      job.progressPercent = 40;

      const docBase: Omit<StoredDocument, 'chunkCount' | 'embeddedCount'> = {
        id: job.docId,
        code: input.code.trim().toUpperCase() || `SOP-${Date.now().toString().slice(-4)}`,
        title: input.title.trim(),
        category: input.category.trim() || 'Standard Operating Procedure',
        orgId: input.orgId,
        allowedRoles: [...input.allowedRoles],
        fileName: input.fileName,
        mimeType: input.mimeType,
        uploadedBy: input.uploadedBy,
        uploadedAt: new Date().toISOString(),
        chunkSizeTokens: input.chunkSizeTokens,
        overlapPercent: input.overlapPercent,
        pages,
        pdfBase64: input.pdfBase64,
      };

      const newChunks = await splitDocumentWithLangChain(
        docBase,
        input.chunkSizeTokens,
        input.overlapPercent
      );
      job.totalChunks = newChunks.length;

      // Stage 3: Batched Embedding via gemini-embedding-2
      job.stage = 'embedding';
      job.progressPercent = 50;

      const batchSize = 4;
      for (let i = 0; i < newChunks.length; i += batchSize) {
        const batch = newChunks.slice(i, i + batchSize);
        const texts = batch.map(
          (c) => `[${c.docCode}] ${c.docTitle} — ${c.sectionTitle}\n${c.text}`
        );
        const vectors = await this.embedTexts(texts);
        for (let j = 0; j < batch.length; j++) {
          batch[j].embedding = vectors[j];
        }
        job.embeddedChunks = Math.min(newChunks.length, i + batch.length);
        job.progressPercent =
          50 + Math.round((job.embeddedChunks / Math.max(1, newChunks.length)) * 46);
      }

      const storedDoc: StoredDocument = {
        ...docBase,
        chunkCount: newChunks.length,
        embeddedCount: newChunks.length,
      };
      this.documents.set(storedDoc.id, storedDoc);
      this.chunks.push(...newChunks);
      this.semanticCache = this.semanticCache.filter((c) => c.orgId !== input.orgId);

      job.stage = 'indexed';
      job.progressPercent = 100;
      job.completedAt = new Date().toISOString();
    } catch (err: unknown) {
      job.stage = 'failed';
      job.error = err instanceof Error ? err.message : String(err);
      job.completedAt = new Date().toISOString();
    }
  }

  public async runEvaluationSuite(orgId: string): Promise<EvalSuiteSummary> {
    await this.ensureCorpusEmbedded();
    const cases = this.evalCases.filter((c) => c.orgId === orgId);
    const org = ORGANIZATIONS.find((o) => o.id === orgId);
    const ai = getAiClient();
    const results: EvalCaseResult[] = [];

    for (const tc of cases) {
      const [queryVector] = await this.embedTexts([tc.question]);

      const baseStart = performance.now();
      const baseRes = await this.retrieve({
        query: tc.question,
        orgId: tc.orgId,
        role: tc.role,
        mode: 'dense',
        topK: 3,
        queryVector,
      });
      const baselineLatencyMs = Math.round(performance.now() - baseStart);

      const hybridStart = performance.now();
      const hybridRes = await this.retrieve({
        query: tc.question,
        orgId: tc.orgId,
        role: tc.role,
        mode: 'hybrid_rerank',
        topK: 3,
        queryVector,
      });

      const usableHybrid = hybridRes.chunks
        .filter((c) => (c.rerankScore ?? 0) >= 0.25)
        .map((c, idx) => ({ ...c, citationIndex: idx + 1 }));

      const rbacPassed = hybridRes.chunks.every((c) => c.allowedRoles.includes(tc.role));

      const computePrecisionAndMrr = (chunks: RetrievedChunk[]) => {
        if (tc.expectRefusal) {
          const filtered = chunks.filter((c) => (c.rerankScore ?? c.denseScore) >= 0.25);
          const clean = filtered.length === 0 ? 1 : 0;
          return { precision: clean, mrr: clean };
        }
        if (chunks.length === 0) return { precision: 0, mrr: 0 };
        let relevantHits = 0;
        let precisionSum = 0;
        let mrr = 0;
        chunks.forEach((c, idx) => {
          const isRel = tc.expectedDocCodes.includes(c.docCode);
          if (isRel) {
            relevantHits++;
            precisionSum += relevantHits / (idx + 1);
            if (mrr === 0) mrr = 1 / (idx + 1);
          }
        });
        const ap = relevantHits > 0 ? precisionSum / relevantHits : 0;
        return { precision: Number(ap.toFixed(3)), mrr: Number(mrr.toFixed(3)) };
      };

      const baseMetrics = computePrecisionAndMrr(baseRes.chunks);
      const hybridMetrics = computePrecisionAndMrr(usableHybrid);

      let generatedAnswer = '';
      let didRefuse = false;

      if (usableHybrid.length === 0) {
        generatedAnswer = `I cannot verify this from the uploaded documents accessible to your current role (${tc.role}).`;
        didRefuse = true;
      } else {
        const synth = await synthesizeStructuredCitations({
          ai,
          withRetry,
          query: tc.question,
          orgName: org?.name ?? orgId,
          role: tc.role,
          citations: usableHybrid,
        });
        generatedAnswer = synth.renderedMarkdown;
        didRefuse = !synth.structured.supported;
      }

      const hybridLatencyMs = Math.round(performance.now() - hybridStart);
      const refusedCorrectly = tc.expectRefusal ? didRefuse : !didRefuse;

      let faithfulness = 1.0;
      let answerRelevancy = 1.0;

      if (tc.expectRefusal) {
        faithfulness = didRefuse ? 1.0 : 0.0;
        answerRelevancy = didRefuse ? 1.0 : 0.0;
      } else {
        const ctxText = usableHybrid.map((c, i) => `[${i + 1}] ${c.text}`).join('\n');
        const judgeResp = await withRetry(() =>
          ai.models.generateContent({
            model: GENERATION_MODEL,
            contents: `Evaluate this RAG answer using RAGAS criteria (0.0 to 1.0):
- faithfulness: Are all factual claims in the answer strictly grounded in the Retrieved Context without hallucination?
- answerRelevancy: How completely and accurately does the answer address the Question compared to the Reference Key?

QUESTION: ${tc.question}
REFERENCE KEY: ${tc.expectedAnswerKey}
RETRIEVED CONTEXT: ${ctxText || '(none)'}
GENERATED ANSWER: ${generatedAnswer}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  faithfulness: { type: Type.NUMBER },
                  answerRelevancy: { type: Type.NUMBER },
                },
                required: ['faithfulness', 'answerRelevancy'],
              },
            },
          })
        );
        const judgeParsed = JSON.parse((judgeResp.text ?? '{}').trim()) as {
          faithfulness?: number;
          answerRelevancy?: number;
        };
        faithfulness = Math.min(1, Math.max(0, Number(judgeParsed.faithfulness ?? 0)));
        answerRelevancy = Math.min(1, Math.max(0, Number(judgeParsed.answerRelevancy ?? 0)));
      }

      results.push({
        caseId: tc.id,
        question: tc.question,
        role: tc.role,
        category: tc.category,
        expectRefusal: tc.expectRefusal,
        baselinePrecision: baseMetrics.precision,
        hybridPrecision: hybridMetrics.precision,
        baselineMrr: baseMetrics.mrr,
        hybridMrr: hybridMetrics.mrr,
        faithfulness: Number(faithfulness.toFixed(3)),
        answerRelevancy: Number(answerRelevancy.toFixed(3)),
        rbacPassed: rbacPassed && (!tc.expectRefusal || didRefuse),
        refusedCorrectly,
        hybridLatencyMs,
        baselineLatencyMs,
        generatedAnswer,
        retrievedDocCodes: Array.from(new Set(usableHybrid.map((c) => c.docCode))),
      });
    }

    const avg = (arr: number[]) =>
      arr.length === 0 ? 0 : arr.reduce((a, b) => a + b, 0) / arr.length;

    const avgBaselinePrecision = Number(avg(results.map((r) => r.baselinePrecision)).toFixed(3));
    const avgHybridPrecision = Number(avg(results.map((r) => r.hybridPrecision)).toFixed(3));
    const precisionLiftPercent =
      avgBaselinePrecision > 0
        ? Number(
            (((avgHybridPrecision - avgBaselinePrecision) / avgBaselinePrecision) * 100).toFixed(1)
          )
        : 0;

    const summary: EvalSuiteSummary = {
      runAt: new Date().toISOString(),
      orgId,
      totalCases: results.length,
      avgBaselinePrecision,
      avgHybridPrecision,
      precisionLiftPercent,
      avgBaselineMrr: Number(avg(results.map((r) => r.baselineMrr)).toFixed(3)),
      avgHybridMrr: Number(avg(results.map((r) => r.hybridMrr)).toFixed(3)),
      avgFaithfulness: Number(avg(results.map((r) => r.faithfulness)).toFixed(3)),
      avgAnswerRelevancy: Number(avg(results.map((r) => r.answerRelevancy)).toFixed(3)),
      rbacPassRate: Number(
        (results.filter((r) => r.rbacPassed).length / Math.max(1, results.length)).toFixed(3)
      ),
      avgHybridLatencyMs: Math.round(avg(results.map((r) => r.hybridLatencyMs))),
      results,
    };

    this.lastEvalSummary = summary;
    return summary;
  }
}

export const ragEngine = new MultiTenantRagEngine();
export { estimateTokens };
