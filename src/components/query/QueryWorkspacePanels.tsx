import React from 'react';
import { RotateCcw, ShieldCheck } from 'lucide-react';
import type {
  Organization,
  PipelineRuntimeInfo,
  RetrievalMode,
  UserRole,
} from '../../types/rag';

const RETRIEVAL_MODES: { value: RetrievalMode; label: string }[] = [
  { value: 'hybrid_rerank', label: 'Hybrid + Rerank' },
  { value: 'hybrid_rrf', label: 'Hybrid RRF' },
  { value: 'dense', label: 'Dense Vector' },
  { value: 'bm25', label: 'BM25 Keyword' },
];

interface QueryWorkspaceControlsProps {
  mode: RetrievalMode;
  onModeChange: (mode: RetrievalMode) => void;
  useSemanticCache: boolean;
  onSemanticCacheChange: (enabled: boolean) => void;
  allowGeneralFallback: boolean;
  onGeneralFallbackChange: (enabled: boolean) => void;
  hasTurns: boolean;
  onClear: () => void;
  activeOrg: Organization;
  activeRole: UserRole;
  pipelineInfo: PipelineRuntimeInfo | null;
  authorizedDocsCount: number;
  totalDocsCount: number;
}

export function formatRerankerName(provider: PipelineRuntimeInfo['activeReranker']): string {
  if (provider === 'cohere_rerank_v3.5') return 'Cohere Rerank v3.5';
  if (provider === 'gemini_cross_encoder') return 'Gemini Cross-Encoder';
  return 'Disabled';
}

export const QueryWorkspaceControls: React.FC<QueryWorkspaceControlsProps> = ({
  mode,
  onModeChange,
  useSemanticCache,
  onSemanticCacheChange,
  allowGeneralFallback,
  onGeneralFallbackChange,
  hasTurns,
  onClear,
  activeOrg,
  activeRole,
  pipelineInfo,
  authorizedDocsCount,
  totalDocsCount,
}) => (
  <>
    <div className="query-toolbar px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white shrink-0">
      <div className="query-mode-tabs flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
        {RETRIEVAL_MODES.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={mode === item.value}
            onClick={() => onModeChange(item.value)}
            className={`query-mode-button px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === item.value
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="query-settings flex items-center gap-3.5">
        <label className="query-settings-label inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={allowGeneralFallback}
            onChange={(event) => onGeneralFallbackChange(event.target.checked)}
            className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
          />
          <span>General AI Fallback</span>
        </label>

        <label className="query-settings-label inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={useSemanticCache}
            onChange={(event) => onSemanticCacheChange(event.target.checked)}
            className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
          />
          <span>Cache (&ge;0.95)</span>
        </label>

        {hasTurns && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>
    </div>

    <div className="query-scope-banner px-5 py-2.5 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 shrink-0">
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
        {authorizedDocsCount} of {totalDocsCount} tenant docs authorized
        {totalDocsCount > authorizedDocsCount && (
          <span className="text-amber-700 ml-2">
            ({totalDocsCount - authorizedDocsCount} restricted pre-retrieval)
          </span>
        )}
      </div>
    </div>
  </>
);

interface QueryPreset {
  label: string;
  prompt: string;
  note: string;
}

interface QueryWorkspaceEmptyStateProps {
  activeOrg: Organization;
  activeRole: UserRole;
  rerankerName: string;
  presets: QueryPreset[];
  onQuery: (prompt: string) => void;
}

export const QueryWorkspaceEmptyState: React.FC<QueryWorkspaceEmptyStateProps> = ({
  activeOrg,
  activeRole,
  rerankerName,
  presets,
  onQuery,
}) => (
  <div className="query-empty-state max-w-2xl mx-auto py-4 space-y-6">
    <div className="query-intro">
      <div className="query-eyebrow">Trusted knowledge workspace</div>
      <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
        Citation-Grounded Multi-Tenant Retrieval
      </h1>
      <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
        Ask a question across your authorized knowledge base and verify every answer against its source.
        Powered by a LangChain.js <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">RbacHybridRetriever</code>,{' '}
        <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">RunnableSequence</code> reranking
        ({rerankerName}), and structured JSON citations. Select a citation to inspect the exact passage.
      </p>
    </div>

    <div className="space-y-2.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p className="text-xs font-semibold text-slate-600">
          Suggested questions
        </p>
        <p className="text-[11px] text-slate-500">
          {activeOrg.name} <span aria-hidden="true">·</span> {activeRole} access
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {presets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => onQuery(preset.prompt)}
            className="query-preset text-left p-3.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60 transition-colors cursor-pointer group"
          >
            <div className="text-xs font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
              {preset.label}
            </div>
            <div className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
              {preset.prompt}
            </div>
            <div className="text-[11px] text-slate-400 mt-2 font-mono">
              {preset.note}
            </div>
          </button>
        ))}
      </div>
    </div>
  </div>
);
