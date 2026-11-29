import React, { useState } from 'react';
import {
  Play,
  Download,
  Plus,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type {
  EvalSuiteSummary,
  EvalTestCase,
  Organization,
  StoredDocument,
  UserRole,
} from '../types/rag';

interface EvaluationLabViewProps {
  authToken: string;
  activeOrg: Organization;
  documents: StoredDocument[];
  evalCases: EvalTestCase[];
  summary: EvalSuiteSummary | null;
  onSummaryUpdated: (summary: EvalSuiteSummary) => void;
  onCaseAdded: () => void;
}

const ALL_ROLES: UserRole[] = ['Admin', 'Clinician', 'HR', 'Intern'];

export const EvaluationLabView: React.FC<EvaluationLabViewProps> = ({
  authToken,
  activeOrg,
  documents,
  evalCases,
  summary,
  onSummaryUpdated,
  onCaseAdded,
}) => {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedCaseId, setExpandedCaseId] = useState<string | null>(null);

  // Add test case form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newQuestion, setNewQuestion] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('Clinician');
  const [newCategory, setNewCategory] =
    useState<EvalTestCase['category']>('Exact Keyword');
  const [newExpectedCodes, setNewExpectedCodes] = useState('');
  const [newExpectedKey, setNewExpectedKey] = useState('');
  const [newExpectRefusal, setNewExpectRefusal] = useState(false);
  const [savingCase, setSavingCase] = useState(false);

  const runSuite = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const resp = await fetch('/api/eval/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ orgId: activeOrg.id }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Evaluation suite failed.');
      }
      onSummaryUpdated(data.summary);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Evaluation run failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleAddCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim()) return;
    setSavingCase(true);
    try {
      const codes = newExpectedCodes
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const resp = await fetch('/api/eval/cases', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          orgId: activeOrg.id,
          question: newQuestion.trim(),
          role: newRole,
          category: newCategory,
          expectedDocCodes: newExpectRefusal ? [] : codes,
          expectedAnswerKey: newExpectedKey.trim(),
          expectRefusal: newExpectRefusal,
        }),
      });
      if (resp.ok) {
        setNewQuestion('');
        setNewExpectedCodes('');
        setNewExpectedKey('');
        setNewExpectRefusal(false);
        setShowAddForm(false);
        onCaseAdded();
      }
    } finally {
      setSavingCase(false);
    }
  };

  const exportMarkdownReport = () => {
    if (!summary) return;
    const lines = [
      `# DocuGuard RAG Evaluation Benchmark Report`,
      ``,
      `- **Tenant:** ${activeOrg.name} (\`${activeOrg.id}\`)`,
      `- **Run Timestamp:** ${summary.runAt}`,
      `- **Test Cases:** ${summary.totalCases}`,
      ``,
      `## Aggregate RAGAS & Retrieval Metrics`,
      ``,
      `| Metric | Baseline Dense Cosine | Two-Stage Hybrid + Rerank |`,
      `| :--- | :---: | :---: |`,
      `| Context Precision@3 | ${(summary.avgBaselinePrecision * 100).toFixed(1)}% | **${(summary.avgHybridPrecision * 100).toFixed(1)}%** (${summary.precisionLiftPercent >= 0 ? '+' : ''}${summary.precisionLiftPercent}%) |`,
      `| Mean Reciprocal Rank (MRR) | ${summary.avgBaselineMrr.toFixed(3)} | **${summary.avgHybridMrr.toFixed(3)}** |`,
      `| Faithfulness (Groundedness) | — | **${(summary.avgFaithfulness * 100).toFixed(1)}%** |`,
      `| Answer Relevancy | — | **${(summary.avgAnswerRelevancy * 100).toFixed(1)}%** |`,
      `| RBAC Security Pass Rate | — | **${(summary.rbacPassRate * 100).toFixed(1)}%** |`,
      `| Avg End-to-End Latency | — | ${summary.avgHybridLatencyMs} ms |`,
      ``,
      `## Per-Case Results`,
      ``,
      `| Role | Category | Base Prec | Hybrid Prec | Faithfulness | Relevancy | RBAC | Question |`,
      `| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |`,
      ...summary.results.map(
        (r) =>
          `| ${r.role} | ${r.category} | ${(r.baselinePrecision * 100).toFixed(0)}% | ${(r.hybridPrecision * 100).toFixed(0)}% | ${(r.faithfulness * 100).toFixed(0)}% | ${(r.answerRelevancy * 100).toFixed(0)}% | ${r.rbacPassed ? 'PASS' : 'FAIL'} | ${r.question.replace(/\|/g, ' ')} |`
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `docuguard-eval-${activeOrg.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeSummary = summary && summary.orgId === activeOrg.id ? summary : null;

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-[1360px] w-full mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Automated RAGAS Evaluation Suite
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Benchmarks Baseline Dense Cosine Search against Two-Stage Hybrid (BM25 + Dense + Cross-Encoder Rerank) with strict RBAC refusal verification on {activeOrg.name}.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeSummary && (
            <button
              type="button"
              onClick={exportMarkdownReport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Markdown
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Test Case
          </button>
          <button
            type="button"
            disabled={running || evalCases.length === 0}
            onClick={runSuite}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            {running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>{running ? 'Running Benchmark...' : `Run Suite (${evalCases.length})`}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2.5 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Add Custom Evaluation Case Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddCase}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Add Benchmark Test Case
            </h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Evaluation Question
              </label>
              <input
                type="text"
                required
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
                placeholder="e.g. What is the maximum single loading dose of Vancomycin?"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Test Role
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Category
                </label>
                <select
                  value={newCategory}
                  onChange={(e) =>
                    setNewCategory(e.target.value as EvalTestCase['category'])
                  }
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md"
                >
                  <option value="Exact Keyword">Exact Keyword</option>
                  <option value="Clinical Dosing">Clinical Dosing</option>
                  <option value="Multi-Hop SOP">Multi-Hop SOP</option>
                  <option value="RBAC Access Control">RBAC Access Control</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Expected Document Codes (comma-separated, available:{' '}
                {documents.map((d) => d.code).join(', ')})
              </label>
              <input
                type="text"
                disabled={newExpectRefusal}
                value={newExpectedCodes}
                onChange={(e) => setNewExpectedCodes(e.target.value)}
                placeholder="e.g. SOP-CLN-402"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reference Answer Key (for LLM-as-a-Judge)
              </label>
              <input
                type="text"
                value={newExpectedKey}
                onChange={(e) => setNewExpectedKey(e.target.value)}
                placeholder="Key facts or expected RBAC refusal condition"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={newExpectRefusal}
                onChange={(e) => setNewExpectRefusal(e.target.checked)}
                className="rounded border-slate-300 text-blue-700"
              />
              <span>Expect strict RBAC refusal (negative security test case)</span>
            </label>
            <button
              type="submit"
              disabled={savingCase}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              {savingCase ? 'Saving...' : 'Save Test Case'}
            </button>
          </div>
        </form>
      )}

      {/* Benchmark KPI Strip */}
      {activeSummary && (
        <section className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">Context Precision@3</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {(activeSummary.avgHybridPrecision * 100).toFixed(1)}%
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
              Baseline {(activeSummary.avgBaselinePrecision * 100).toFixed(1)}%
              <span
                className={`ml-1.5 font-medium ${
                  activeSummary.precisionLiftPercent >= 0
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              >
                ({activeSummary.precisionLiftPercent >= 0 ? '+' : ''}
                {activeSummary.precisionLiftPercent}%)
              </span>
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">Mean Reciprocal Rank</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {activeSummary.avgHybridMrr.toFixed(3)}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
              Baseline {activeSummary.avgBaselineMrr.toFixed(3)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">Faithfulness</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {(activeSummary.avgFaithfulness * 100).toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Grounded claim score
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500">Answer Relevancy</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {(activeSummary.avgAnswerRelevancy * 100).toFixed(1)}%
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Reference alignment
            </div>
          </div>

          <div className="p-4 col-span-2 lg:col-span-1">
            <div className="text-xs text-slate-500">RBAC Compliance</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
              {(activeSummary.rbacPassRate * 100).toFixed(0)}%
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
              Avg {activeSummary.avgHybridLatencyMs} ms/query
            </div>
          </div>
        </section>
      )}

      {/* Results or Ready Test Suite Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            {activeSummary
              ? `Benchmark Results (${activeSummary.results.length} Cases)`
              : `Configured Evaluation Dataset (${evalCases.length} Cases)`}
          </h2>
          {activeSummary && (
            <span className="text-[11px] font-mono text-slate-500">
              Last run: {new Date(activeSummary.runAt).toLocaleTimeString()}
            </span>
          )}
        </div>

        {evalCases.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No evaluation test cases configured for {activeOrg.name} yet. Click “Add Test Case” to create one.
          </div>
        ) : activeSummary ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Test Case & Role</th>
                  <th className="py-2.5 px-3 text-right">Dense Prec</th>
                  <th className="py-2.5 px-3 text-right">Hybrid+Rerank</th>
                  <th className="py-2.5 px-3 text-right">Faithful</th>
                  <th className="py-2.5 px-3 text-right">Relevancy</th>
                  <th className="py-2.5 px-3 text-right">Latency</th>
                  <th className="py-2.5 px-5 text-right">RBAC Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {activeSummary.results.map((r) => {
                  const isOpen = expandedCaseId === r.caseId;
                  return (
                    <React.Fragment key={r.caseId}>
                      <tr
                        onClick={() =>
                          setExpandedCaseId(isOpen ? null : r.caseId)
                        }
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-5 max-w-md">
                          <div className="flex items-start gap-2">
                            {isOpen ? (
                              <ChevronUp className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                            )}
                            <div>
                              <div className="font-medium text-slate-900">
                                {r.question}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                                Role: {r.role} · {r.category}
                                {r.expectRefusal ? ' · Expects Refusal' : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {(r.baselinePrecision * 100).toFixed(0)}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {(r.hybridPrecision * 100).toFixed(0)}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {(r.faithfulness * 100).toFixed(0)}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {(r.answerRelevancy * 100).toFixed(0)}%
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500">
                          {r.hybridLatencyMs} ms
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          {r.rbacPassed ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Pass
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                              <XCircle className="w-3.5 h-3.5" />
                              Fail
                            </span>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={7} className="px-10 py-3.5 space-y-2">
                            <div className="text-[11px] font-mono text-slate-500">
                              Retrieved Sources:{' '}
                              {r.retrievedDocCodes.length > 0
                                ? r.retrievedDocCodes.join(', ')
                                : 'None (blocked by RBAC / reranker threshold)'}
                            </div>
                            <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                              {r.generatedAnswer}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Evaluation Question</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-5">Expected Sources / Policy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {evalCases.map((tc) => (
                  <tr key={tc.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-5 font-medium text-slate-900">
                      {tc.question}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {tc.role}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {tc.category}
                    </td>
                    <td className="py-3 px-5 font-mono text-[11px] text-slate-600">
                      {tc.expectRefusal
                        ? 'Strict RBAC Refusal (0 restricted chunks)'
                        : tc.expectedDocCodes.join(', ')}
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
