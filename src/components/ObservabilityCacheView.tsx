import React, { useMemo, useState } from 'react';
import {
  Trash2,
  ThumbsUp,
  ThumbsDown,
  Zap,
  ShieldAlert,
  Activity,
} from 'lucide-react';
import type {
  Organization,
  QueryLogEntry,
  SemanticCacheEntry,
} from '../types/rag';

interface ObservabilityCacheViewProps {
  authToken: string;
  isAdmin: boolean;
  activeOrg: Organization;
  logs: QueryLogEntry[];
  cacheEntries: SemanticCacheEntry[];
  onRefresh: () => void;
}

export const ObservabilityCacheView: React.FC<ObservabilityCacheViewProps> = ({
  authToken,
  isAdmin,
  activeOrg,
  logs,
  cacheEntries,
  onRefresh,
}) => {
  const [clearingCache, setClearingCache] = useState(false);

  const metrics = useMemo(() => {
    const total = logs.length;
    const hits = logs.filter((l) => l.cacheHit);
    const misses = logs.filter((l) => !l.cacheHit);
    const avgHitMs =
      hits.length > 0
        ? Math.round(hits.reduce((s, l) => s + l.latency.totalMs, 0) / hits.length)
        : 0;
    const avgMissMs =
      misses.length > 0
        ? Math.round(
            misses.reduce((s, l) => s + l.latency.totalMs, 0) / misses.length
          )
        : 0;
    const totalTokens = logs.reduce(
      (s, l) => s + l.promptTokens + l.completionTokens,
      0
    );
    const totalRbacBlocked = logs.reduce(
      (s, l) => s + l.rbacStats.blockedByRole,
      0
    );
    const upVotes = logs.filter((l) => l.feedback === 'up').length;
    const downVotes = logs.filter((l) => l.feedback === 'down').length;
    const hitRate = total > 0 ? (hits.length / total) * 100 : 0;

    return {
      total,
      hitCount: hits.length,
      hitRate,
      avgHitMs,
      avgMissMs,
      totalTokens,
      totalRbacBlocked,
      upVotes,
      downVotes,
    };
  }, [logs]);

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      await fetch(`/api/cache?orgId=${encodeURIComponent(activeOrg.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      onRefresh();
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-[1360px] w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Semantic Cache & Query Observability
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor RBAC-scoped semantic cache hits (cosine similarity &ge; 0.95), pipeline stage latency, token usage, and clinician feedback for {activeOrg.name}.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            disabled={clearingCache || cacheEntries.length === 0}
            onClick={handleClearCache}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Flush Tenant Cache ({cacheEntries.length})
          </button>
        )}
      </div>

      {/* Live Telemetry Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">Logged Queries</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.total}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
            {metrics.totalTokens.toLocaleString()} total tokens
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Semantic Cache Hit Rate</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.hitRate.toFixed(1)}%
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
            {metrics.hitCount} hit{metrics.hitCount === 1 ? '' : 's'} · threshold 0.95
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Avg Latency (Cold vs Hit)</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.avgMissMs > 0 ? `${metrics.avgMissMs} ms` : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-emerald-700 mt-1">
            Cache hit avg: {metrics.avgHitMs > 0 ? `${metrics.avgHitMs} ms` : '—'}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">RBAC Chunks Blocked</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.totalRbacBlocked}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Pre-retrieval role filters
          </div>
        </div>

        <div className="p-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-500">Human Feedback</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.upVotes} / {metrics.downVotes}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Helpful vs Flagged
          </div>
        </div>
      </section>

      {/* Semantic Cache Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              RBAC-Scoped Semantic Query Cache
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Partitioned by (orgId, role, retrievalMode) to prevent cross-role leakage
          </span>
        </div>

        {cacheEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No cached queries yet for {activeOrg.name}. Run a query in Query Workspace, then re-ask a paraphrased version under the same role to see a &ge;0.95 cosine cache hit.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Cached Query</th>
                  <th className="py-2.5 px-4">Role Scope</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4 text-right">Citations</th>
                  <th className="py-2.5 px-4 text-right">Cache Hits</th>
                  <th className="py-2.5 px-5 text-right">Last Accessed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {cacheEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 font-medium text-slate-900 max-w-md truncate">
                      {entry.query}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {entry.role}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {entry.retrievalMode}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {entry.citations.length}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700">
                      {entry.hitCount}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(entry.lastHitAt).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Query Execution Audit & Telemetry Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Query Execution & RBAC Audit Log
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {logs.length} record{logs.length === 1 ? '' : 's'}
          </span>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No queries logged yet. Execute a query in Query Workspace to capture latency, token usage, RBAC filtering, and user feedback telemetry.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Time & Query</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Cache</th>
                  <th className="py-2.5 px-3 text-right">Latency</th>
                  <th className="py-2.5 px-3 text-right">Tokens</th>
                  <th className="py-2.5 px-3 text-right">Role Blocked</th>
                  <th className="py-2.5 px-5 text-right">Feedback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 max-w-sm">
                      <div className="font-medium text-slate-900 truncate">
                        {log.query}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {new Date(log.timestamp).toLocaleTimeString()} ·{' '}
                        {log.retrievalMode}
                        {log.refused ? ' · Refused (unverified)' : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {log.role}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap">
                      {log.cacheHit ? (
                        <span className="text-emerald-700 font-medium">
                          Hit ({log.cacheSimilarity?.toFixed(2)})
                        </span>
                      ) : (
                        <span className="text-slate-500">Miss</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {log.latency.totalMs} ms
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {log.promptTokens + log.completionTokens}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {log.rbacStats.blockedByRole > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <ShieldAlert className="w-3 h-3" />
                          {log.rbacStats.blockedByRole}
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {log.feedback === 'up' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <ThumbsUp className="w-3.5 h-3.5" />
                          Helpful
                        </span>
                      ) : log.feedback === 'down' ? (
                        <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                          <ThumbsDown className="w-3.5 h-3.5" />
                          Flagged
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
