import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  ShieldCheck,
  ThumbsUp,
  ThumbsDown,
  Zap,
  RotateCcw,
  AlertCircle,
  Loader2,
  Code2,
  Quote,
  ChevronDown,
  ChevronUp,
  Globe,
  ShieldAlert,
} from 'lucide-react';
import type {
  AnswerSource,
  Organization,
  PipelineRuntimeInfo,
  QueryLatency,
  RbacFilterStats,
  RerankerProvider,
  RetrievalMode,
  RetrievedChunk,
  StoredDocument,
  StructuredCitationResponse,
  UserRole,
} from '../types/rag';
import { CitationText } from './CitationText';
import { SourceDocumentViewer } from './SourceDocumentViewer';

interface ChatTurn {
  id: string;
  query: string;
  answer: string;
  role: UserRole;
  orgId: string;
  mode: RetrievalMode;
  rerankerProvider: RerankerProvider;
  answerSource: AnswerSource;
  citations: RetrievedChunk[];
  structuredOutput: StructuredCitationResponse | null;
  rbacStats: RbacFilterStats | null;
  latency: QueryLatency | null;
  promptTokens: number;
  completionTokens: number;
  cacheHit: boolean;
  cacheSimilarity: number | null;
  cachedQuery?: string;
  logId: string | null;
  feedback: 'up' | 'down' | null;
  streaming: boolean;
  stageLabel: string;
  refused: boolean;
  error?: string;
}

interface QueryWorkspaceProps {
  authToken: string;
  activeOrg: Organization;
  activeRole: UserRole;
  documents: StoredDocument[];
  pipelineInfo: PipelineRuntimeInfo | null;
  onQueryCompleted: () => void;
}

const PRESET_QUERIES: Record<
  string,
  { label: string; prompt: string; note: string }[]
> = {
  org_mercy: [
    {
      label: 'Sepsis Hour-1 & Vancomycin Dose',
      prompt: 'What is the CODE-SEP-1 Hour-1 bundle and the Vancomycin loading dose?',
      note: 'Open to Admin · Clinician · Intern',
    },
    {
      label: 'Pyxis Schedule II Override (Clinician+)',
      prompt:
        'What is the emergency Pyxis override code PX-OVRD-77 policy and waste discrepancy escalation?',
      note: 'Restricted: Admin · Clinician only (blocked for Intern/HR)',
    },
    {
      label: 'HR Disciplinary Matrix & Pay (HR/Admin)',
      prompt:
        'What triggers Tier 3 immediate suspension and what is the FY2026 Department Chair salary band?',
      note: 'Restricted: Admin · HR only (blocked for Clinician/Intern)',
    },
    {
      label: 'Multi-Hop BG-991 + Disciplinary Tier',
      prompt:
        'If a clinician invokes BG-991 to view a coworker chart without a care relationship, what audit and disciplinary penalties apply?',
      note: 'Cross-references SEC-GOV-204 & HR-CONF-09',
    },
  ],
  org_vertex: [
    {
      label: 'LN2 Oxygen Alarm LN2-CRIT-04',
      prompt:
        'What oxygen threshold triggers alarm LN2-CRIT-04 in Room B4 and when is re-entry allowed?',
      note: 'Open to Admin · Clinician · Intern',
    },
    {
      label: 'Phase III Unblinding Key (Clinician+)',
      prompt:
        'What is the IRT unblinding protocol IRT-UNBL-408 and FDA MedWatch SLA for fatal SUSARs?',
      note: 'Restricted: Admin · Clinician only (blocked for Intern/HR)',
    },
    {
      label: 'Autoclave Validation Failure',
      prompt:
        'What temperature and exposure time are required for BSL-2 solid waste autoclaving, and what tag locks out a failed spore strip?',
      note: 'Open to Admin · Clinician · Intern',
    },
  ],
};

const RETRIEVAL_MODES: { value: RetrievalMode; label: string }[] = [
  { value: 'hybrid_rerank', label: 'Hybrid + Rerank' },
  { value: 'hybrid_rrf', label: 'Hybrid RRF' },
  { value: 'dense', label: 'Dense Vector' },
  { value: 'bm25', label: 'BM25 Keyword' },
];

function formatRerankerName(provider: RerankerProvider): string {
  if (provider === 'cohere_rerank_v3.5') return 'Cohere Rerank v3.5';
  if (provider === 'gemini_cross_encoder') return 'Gemini Cross-Encoder';
  return 'Disabled';
}

export const QueryWorkspace: React.FC<QueryWorkspaceProps> = ({
  authToken,
  activeOrg,
  activeRole,
  documents,
  pipelineInfo,
  onQueryCompleted,
}) => {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<RetrievalMode>('hybrid_rerank');
  const [useSemanticCache, setUseSemanticCache] = useState(true);
  const [allowGeneralFallback, setAllowGeneralFallback] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);

  // Split-screen Source Document Viewer selection state
  const [selectedTurnId, setSelectedTurnId] = useState<string | null>(null);
  const [activeCitationIdx, setActiveCitationIdx] = useState<number | null>(null);
  const [activeQuote, setActiveQuote] = useState<string | null>(null);
  const [manualDocId, setManualDocId] = useState<string | null>(null);

  // Per-turn structured JSON inspector toggle
  const [openInspectorIds, setOpenInspectorIds] = useState<Record<string, 'claims' | 'json' | null>>({});

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const authorizedDocs = useMemo(
    () => documents.filter((d) => d.allowedRoles.includes(activeRole)),
    [documents, activeRole]
  );

  const restrictedDocsCount = documents.length - authorizedDocs.length;

  useEffect(() => {
    if (manualDocId && !authorizedDocs.some((d) => d.id === manualDocId)) {
      setManualDocId(authorizedDocs[0]?.id ?? null);
    } else if (!manualDocId && authorizedDocs.length > 0) {
      setManualDocId(authorizedDocs[0].id);
    }
  }, [activeOrg.id, activeRole, authorizedDocs, manualDocId]);

  const activeTurn = useMemo(() => {
    if (selectedTurnId) {
      return turns.find((t) => t.id === selectedTurnId) ?? turns[turns.length - 1] ?? null;
    }
    return turns[turns.length - 1] ?? null;
  }, [turns, selectedTurnId]);

  const activeCitation: RetrievedChunk | null = useMemo(() => {
    if (!activeTurn || activeCitationIdx === null) return null;
    return (
      activeTurn.citations.find((c) => c.citationIndex === activeCitationIdx) ?? null
    );
  }, [activeTurn, activeCitationIdx]);

  const activeDocument: StoredDocument | null = useMemo(() => {
    if (activeCitation) {
      const citedDoc = documents.find((d) => d.id === activeCitation.docId);
      if (citedDoc) return citedDoc;
    }
    if (manualDocId) {
      const manualDoc = authorizedDocs.find((d) => d.id === manualDocId);
      if (manualDoc) return manualDoc;
    }
    return authorizedDocs[0] ?? null;
  }, [activeCitation, documents, manualDocId, authorizedDocs]);

  const handleSelectCitation = (
    turnId: string,
    citationIndex: number,
    quote: string | null = null
  ) => {
    setSelectedTurnId(turnId);
    setActiveCitationIdx(citationIndex);
    setActiveQuote(quote);
  };

  const toggleInspector = (turnId: string, nextMode?: 'claims' | 'json') => {
    setOpenInspectorIds((prev) => {
      const current = prev[turnId] ?? null;
      if (nextMode) {
        return { ...prev, [turnId]: nextMode };
      }
      return { ...prev, [turnId]: current ? null : 'claims' };
    });
  };

  const handleFeedback = async (turnId: string, logId: string | null, fb: 'up' | 'down') => {
    if (!logId) return;
    const currentTurn = turns.find((t) => t.id === turnId);
    const nextFb = currentTurn?.feedback === fb ? null : fb;
    setTurns((prev) =>
      prev.map((t) => (t.id === turnId ? { ...t, feedback: nextFb } : t))
    );
    try {
      await fetch(`/api/logs/${logId}/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ feedback: nextFb }),
      });
      onQueryCompleted();
    } catch {
      // ignore transient network errors
    }
  };

  const runQuery = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed || isStreaming) return;

    const turnId = `turn_${Date.now()}`;
    const newTurn: ChatTurn = {
      id: turnId,
      query: trimmed,
      answer: '',
      role: activeRole,
      orgId: activeOrg.id,
      mode,
      rerankerProvider: 'none',
      answerSource: 'grounded_rag',
      citations: [],
      structuredOutput: null,
      rbacStats: null,
      latency: null,
      promptTokens: 0,
      completionTokens: 0,
      cacheHit: false,
      cacheSimilarity: null,
      logId: null,
      feedback: null,
      streaming: true,
      stageLabel: 'Initializing LangChain RBAC retrieval pipeline...',
      refused: false,
    };

    setTurns((prev) => [...prev, newTurn]);
    setSelectedTurnId(turnId);
    setActiveCitationIdx(null);
    setActiveQuote(null);
    setInput('');
    setIsStreaming(true);

    setTimeout(() => {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 40);

    try {
      const response = await fetch('/api/query/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          query: trimmed,
          orgId: activeOrg.id,
          role: activeRole,
          mode,
          useSemanticCache,
          allowGeneralFallback,
          topK: 5,
        }),
      });

      if (!response.ok || !response.body) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventType = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine);

          if (eventType === 'stage') {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId
                  ? { ...t, stageLabel: String(payload.label ?? '') }
                  : t
              )
            );
          } else if (eventType === 'retrieval') {
            const retrievedCitations: RetrievedChunk[] = payload.citations ?? [];
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId
                  ? {
                      ...t,
                      citations: retrievedCitations,
                      rbacStats: payload.rbacStats ?? null,
                      rerankerProvider: payload.rerankerProvider ?? 'none',
                      answerSource: payload.answerSource ?? t.answerSource,
                      cacheHit: Boolean(payload.cacheHit),
                      cacheSimilarity: payload.cacheSimilarity ?? null,
                      cachedQuery: payload.cachedQuery,
                    }
                  : t
              )
            );
            if (retrievedCitations.length > 0) {
              setActiveCitationIdx(1);
            } else {
              setActiveCitationIdx(null);
              setActiveQuote(null);
            }
          } else if (eventType === 'structured') {
            const structured: StructuredCitationResponse | null =
              payload.structuredOutput ?? null;
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId
                  ? {
                      ...t,
                      structuredOutput: structured,
                      answerSource: structured?.answerSource ?? t.answerSource,
                    }
                  : t
              )
            );
            // Auto-highlight the first claim's exact quote if present
            const firstClaim = structured?.claims?.[0];
            if (firstClaim && firstClaim.citationIndices.length > 0) {
              setActiveCitationIdx(firstClaim.citationIndices[0]);
              setActiveQuote(firstClaim.exactQuote || null);
            }
          } else if (eventType === 'token') {
            const tokenText = String(payload.text ?? '');
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId ? { ...t, answer: t.answer + tokenText } : t
              )
            );
          } else if (eventType === 'done') {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId
                  ? {
                      ...t,
                      streaming: false,
                      logId: payload.logId ?? null,
                      latency: payload.latency ?? null,
                      promptTokens: payload.promptTokens ?? 0,
                      completionTokens: payload.completionTokens ?? 0,
                      rerankerProvider: payload.rerankerProvider ?? t.rerankerProvider,
                      answerSource: payload.answerSource ?? t.answerSource,
                      cacheHit: Boolean(payload.cacheHit),
                      cacheSimilarity: payload.cacheSimilarity ?? null,
                      refused: Boolean(payload.refused),
                    }
                  : t
              )
            );
            onQueryCompleted();
          } else if (eventType === 'error') {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId
                  ? {
                      ...t,
                      streaming: false,
                      error: payload.message || 'Streaming error occurred.',
                    }
                  : t
              )
            );
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Query execution failed.';
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId ? { ...t, streaming: false, error: msg } : t
        )
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const presets = PRESET_QUERIES[activeOrg.id] ?? PRESET_QUERIES.org_mercy;

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
      {/* Left Pane: Grounded Query Stream & Retrieval Controls */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-white">
        {/* Retrieval Configuration Bar */}
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {RETRIEVAL_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setMode(m.value)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === m.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3.5">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={allowGeneralFallback}
                onChange={(e) => setAllowGeneralFallback(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>General AI Fallback</span>
            </label>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={useSemanticCache}
                onChange={(e) => setUseSemanticCache(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Cache (&ge;0.95)</span>
            </label>

            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTurns([]);
                  setActiveCitationIdx(null);
                  setActiveQuote(null);
                  setSelectedTurnId(null);
                }}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Active RBAC Pre-Filter Boundary & LangChain Runtime Summary */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
            <span className="truncate">
              RBAC scope: <strong className="font-semibold text-slate-900">{activeOrg.name}</strong>
              <span className="mx-1.5 text-slate-400">·</span>
              Role: <strong className="font-semibold text-slate-900">{activeRole}</strong>
              <span className="mx-1.5 text-slate-400 hidden xl:inline">·</span>
              <span className="hidden xl:inline text-slate-500 font-mono text-[11px]">
                LangChain.js ·{' '}
                {pipelineInfo
                  ? formatRerankerName(pipelineInfo.activeReranker)
                  : 'Cross-Encoder'}{' '}
                · JSON Citations
              </span>
            </span>
          </div>
          <div className="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
            {authorizedDocs.length} of {documents.length} tenant docs authorized
            {restrictedDocsCount > 0 && (
              <span className="text-amber-700 ml-2">
                ({restrictedDocsCount} restricted pre-retrieval)
              </span>
            )}
          </div>
        </div>

        {/* Conversation Feed */}
        <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
          {turns.length === 0 ? (
            <div className="max-w-2xl mx-auto py-4 space-y-6">
              <div>
                <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
                  Citation-Grounded Multi-Tenant Retrieval
                </h1>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Powered by a LangChain.js <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">RbacHybridRetriever</code> + <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">RunnableSequence</code> Cross-Encoder Reranker ({pipelineInfo ? formatRerankerName(pipelineInfo.activeReranker) : 'Gemini Cross-Encoder'}) and Gemini Structured JSON Citation Outputs. Click any inline marker or extracted quote to highlight the exact source text.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">
                  Test prompts for {activeOrg.name} (active role: {activeRole})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {presets.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => runQuery(p.prompt)}
                      className="text-left p-3.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60 transition-colors cursor-pointer group"
                    >
                      <div className="text-xs font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                        {p.label}
                      </div>
                      <div className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                        {p.prompt}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-2 font-mono">
                        {p.note}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-7">
              {turns.map((turn) => {
                const inspectorMode = openInspectorIds[turn.id] ?? null;
                return (
                  <div key={turn.id} className="space-y-3">
                    {/* User Query Header */}
                    <div className="flex items-start justify-between gap-4 pb-2 border-b border-slate-100">
                      <div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          Queried as {turn.role} · {turn.mode.replace('_', ' + ')}
                          {turn.rerankerProvider !== 'none'
                            ? ` · ${formatRerankerName(turn.rerankerProvider)}`
                            : ''}
                        </div>
                        <p className="text-[15px] font-medium text-slate-900 mt-0.5">
                          {turn.query}
                        </p>
                      </div>
                    </div>

                    {/* Error State */}
                    {turn.error && (
                      <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold">Query Pipeline Error</div>
                          <div className="mt-0.5">{turn.error}</div>
                        </div>
                      </div>
                    )}

                    {/* Grounded Answer Body */}
                    {!turn.error && (
                      <div className="space-y-3">
                        {turn.cacheHit && (
                          <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50/70 border border-emerald-200 rounded-md px-3 py-2">
                            <Zap className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span>
                              Semantic cache hit (<span className="font-mono tabular-nums">{turn.cacheSimilarity?.toFixed(3)}</span> cosine similarity) — served from RBAC-scoped cache for {turn.role}.
                            </span>
                          </div>
                        )}

                        {!turn.streaming && turn.answerSource === 'general_knowledge' && (
                          <div className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                            <Globe className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                            <span>
                              General AI Knowledge — no matching internal SOPs found (RBAC guardrail passed).
                            </span>
                          </div>
                        )}

                        {!turn.streaming && turn.answerSource === 'rbac_refusal' && (
                          <div className="flex items-center gap-2 text-xs text-amber-900 bg-amber-50/80 border border-amber-200 rounded-md px-3 py-2">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            <span>
                              RBAC Access Guardrail — restricted organization policy blocked for role {turn.role}.
                            </span>
                          </div>
                        )}

                        {turn.streaming && !turn.answer ? (
                          <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700 shrink-0" />
                            <span>{turn.stageLabel}</span>
                          </div>
                        ) : (
                          <div className="text-slate-800">
                            <CitationText
                              text={turn.answer}
                              activeCitation={
                                activeTurn?.id === turn.id ? activeCitationIdx : null
                              }
                              maxCitation={turn.citations.length}
                              onSelectCitation={(idx) =>
                                handleSelectCitation(turn.id, idx, null)
                              }
                            />
                          </div>
                        )}

                        {/* Inline Citations Strip + Structured JSON Inspector Trigger */}
                        {(turn.citations.length > 0 || turn.structuredOutput) && (
                          <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {turn.citations.length > 0 && (
                                <span className="text-[11px] text-slate-500 mr-1">
                                  Sources:
                                </span>
                              )}
                              {turn.citations.map((c) => {
                                const isSelected =
                                  activeTurn?.id === turn.id &&
                                  activeCitationIdx === c.citationIndex;
                                return (
                                  <button
                                    key={c.chunkId}
                                    type="button"
                                    onClick={() =>
                                      handleSelectCitation(
                                        turn.id,
                                        c.citationIndex,
                                        null
                                      )
                                    }
                                    className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer whitespace-nowrap ${
                                      isSelected
                                        ? 'bg-blue-700 text-white border-blue-700'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-300 hover:text-blue-700'
                                    }`}
                                  >
                                    [{c.citationIndex}] {c.docCode} · p.{c.pageNumber}
                                    {c.rerankScore !== null
                                      ? ` · ${c.rerankScore.toFixed(2)}`
                                      : ''}
                                  </button>
                                );
                              })}
                            </div>

                            {turn.structuredOutput && (
                              <button
                                type="button"
                                onClick={() => toggleInspector(turn.id)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <Code2 className="w-3.5 h-3.5 text-blue-700" />
                                <span>
                                  Structured Citations (
                                  {turn.structuredOutput.claims.length})
                                </span>
                                {inspectorMode ? (
                                  <ChevronUp className="w-3 h-3 text-slate-400" />
                                ) : (
                                  <ChevronDown className="w-3 h-3 text-slate-400" />
                                )}
                              </button>
                            )}
                          </div>
                        )}

                        {/* Expandable Structured JSON Citation Claims / Schema Inspector */}
                        {turn.structuredOutput && inspectorMode && (
                          <div className="border border-slate-200 rounded-lg bg-slate-50/70 overflow-hidden">
                            <div className="px-3.5 py-2 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
                              <span className="text-[11px] font-mono text-slate-600">
                                Gemini Structured JSON Output · supported:{' '}
                                <strong
                                  className={
                                    turn.structuredOutput.supported
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }
                                >
                                  {String(turn.structuredOutput.supported)}
                                </strong>
                              </span>
                              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded">
                                <button
                                  type="button"
                                  onClick={() => toggleInspector(turn.id, 'claims')}
                                  className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                                    inspectorMode === 'claims'
                                      ? 'bg-white text-slate-900 shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Verified Claims
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleInspector(turn.id, 'json')}
                                  className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                                    inspectorMode === 'json'
                                      ? 'bg-white text-slate-900 shadow-2xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Raw JSON
                                </button>
                              </div>
                            </div>

                            {inspectorMode === 'claims' ? (
                              turn.structuredOutput.claims.length === 0 ? (
                                <div className="p-3.5 text-xs text-slate-600">
                                  Refusal rationale:{' '}
                                  {turn.structuredOutput.refusalReason ||
                                    'No verified supporting claims in authorized passages.'}
                                </div>
                              ) : (
                                <div className="divide-y divide-slate-200/80">
                                  {turn.structuredOutput.claims.map((claim, idx) => {
                                    const primaryCite = claim.citationIndices[0];
                                    return (
                                      <div
                                        key={idx}
                                        className="px-3.5 py-2.5 space-y-1.5 text-xs"
                                      >
                                        <div className="flex items-start justify-between gap-3">
                                          <p className="text-slate-800 leading-relaxed">
                                            {claim.statement}
                                          </p>
                                          <span className="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                                            conf {claim.confidence.toFixed(2)}
                                          </span>
                                        </div>
                                        {claim.exactQuote && primaryCite && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleSelectCitation(
                                                turn.id,
                                                primaryCite,
                                                claim.exactQuote
                                              )
                                            }
                                            className="inline-flex items-start gap-1.5 text-left text-[11px] text-blue-700 hover:text-blue-900 cursor-pointer"
                                          >
                                            <Quote className="w-3 h-3 mt-0.5 shrink-0" />
                                            <span className="font-mono">
                                              Highlight quote in [{primaryCite}]: “
                                              {claim.exactQuote}”
                                            </span>
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )
                            ) : (
                              <pre className="p-3.5 text-[11px] font-mono text-slate-800 overflow-x-auto max-h-64 leading-relaxed">
                                {JSON.stringify(turn.structuredOutput, null, 2)}
                              </pre>
                            )}
                          </div>
                        )}

                        {/* Execution Metrics & Human Feedback Footer */}
                        {!turn.streaming && turn.latency && (
                          <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums">
                              <span>Total {turn.latency.totalMs} ms</span>
                              <span aria-hidden="true">·</span>
                              <span>Embed {turn.latency.embedMs} ms</span>
                              {!turn.cacheHit && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Retrieve {turn.latency.retrieveMs} ms</span>
                                  {turn.latency.rerankMs > 0 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>Rerank {turn.latency.rerankMs} ms</span>
                                    </>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span>JSON Gen {turn.latency.generateMs} ms</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>
                                {turn.promptTokens + turn.completionTokens} tok
                              </span>
                              {turn.rbacStats && turn.rbacStats.blockedByRole > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-700">
                                    {turn.rbacStats.blockedByRole} role-blocked
                                  </span>
                                </>
                              )}
                            </div>

                            {/* Thumbs Up / Down Logging */}
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label="Mark response helpful"
                                onClick={() =>
                                  handleFeedback(turn.id, turn.logId, 'up')
                                }
                                className={`p-1.5 rounded hover:bg-slate-100 transition-colors cursor-pointer ${
                                  turn.feedback === 'up'
                                    ? 'text-emerald-700 bg-emerald-50'
                                    : 'text-slate-400 hover:text-slate-700'
                                }`}
                              >
                                <ThumbsUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Flag response inaccurate"
                                onClick={() =>
                                  handleFeedback(turn.id, turn.logId, 'down')
                                }
                                className={`p-1.5 rounded hover:bg-slate-100 transition-colors cursor-pointer ${
                                  turn.feedback === 'down'
                                    ? 'text-red-700 bg-red-50'
                                    : 'text-slate-400 hover:text-slate-700'
                                }`}
                              >
                                <ThumbsDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={feedEndRef} />
            </div>
          )}
        </div>

        {/* Sticky Query Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runQuery(input);
          }}
          className="px-5 py-3.5 border-t border-slate-200 bg-white shrink-0"
        >
          <div className="max-w-3xl mx-auto flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isStreaming}
              placeholder={`Ask ${activeOrg.name} SOPs or any general question as ${activeRole}...`}
              className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={isStreaming || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isStreaming ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{isStreaming ? 'Running' : 'Run Query'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Right Split-Screen Pane: Interactive Source Document & Page Highlight Viewer */}
      <div className="w-full lg:w-[45%] xl:w-[46%] h-[460px] lg:h-auto shrink-0 border-t lg:border-t-0 border-slate-200">
        <SourceDocumentViewer
          document={activeDocument}
          activeCitation={activeCitation}
          activeQuote={activeQuote}
          allCitations={activeTurn?.citations ?? []}
          onSelectCitation={(idx) => {
            if (activeTurn) {
              handleSelectCitation(activeTurn.id, idx, null);
            }
          }}
          availableDocs={authorizedDocs}
          onSelectDocument={(docId) => {
            setManualDocId(docId);
            setActiveCitationIdx(null);
            setActiveQuote(null);
          }}
        />
      </div>
    </div>
  );
};
