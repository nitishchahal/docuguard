import React, { useEffect, useState } from 'react';
import {
  FileText,
  Trash2,
  Upload,
  Eye,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Search,
} from 'lucide-react';
import type {
  DocumentChunk,
  IngestionJob,
  Organization,
  StoredDocument,
  UserRole,
} from '../types/rag';

interface KnowledgeQueueViewProps {
  authToken: string;
  activeOrg: Organization;
  documents: StoredDocument[];
  jobs: IngestionJob[];
  onOpenUpload: () => void;
  onRefresh: () => void;
}

const ALL_ROLES: UserRole[] = ['Admin', 'Clinician', 'HR', 'Intern'];

const STAGE_LABEL: Record<IngestionJob['stage'], string> = {
  queued: 'Queued in worker',
  extracting: 'Layout-aware extraction',
  chunking: 'Semantic chunking',
  embedding: 'Embedding vectors',
  indexed: 'Indexed & live',
  failed: 'Ingestion failed',
};

export const KnowledgeQueueView: React.FC<KnowledgeQueueViewProps> = ({
  authToken,
  activeOrg,
  documents,
  jobs,
  onOpenUpload,
  onRefresh,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'All' | UserRole>('All');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [docChunks, setDocChunks] = useState<Omit<DocumentChunk, 'embedding'>[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);
  const [savingDocId, setSavingDocId] = useState<string | null>(null);

  const hasActiveJobs = jobs.some(
    (j) => j.stage !== 'indexed' && j.stage !== 'failed'
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = window.setInterval(() => {
      onRefresh();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveJobs, onRefresh]);

  const inspectDocument = async (docId: string) => {
    if (selectedDocId === docId) {
      setSelectedDocId(null);
      setDocChunks([]);
      return;
    }
    setSelectedDocId(docId);
    setLoadingChunks(true);
    try {
      const resp = await fetch(`/api/documents/${docId}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (resp.ok) {
        const data = await resp.json();
        setDocChunks(data.chunks ?? []);
      }
    } finally {
      setLoadingChunks(false);
    }
  };

  const toggleDocRole = async (doc: StoredDocument, role: UserRole) => {
    const exists = doc.allowedRoles.includes(role);
    if (exists && doc.allowedRoles.length === 1) return; // Must keep at least one role
    const nextRoles = exists
      ? doc.allowedRoles.filter((r) => r !== role)
      : [...doc.allowedRoles, role];

    setSavingDocId(doc.id);
    try {
      const resp = await fetch(`/api/documents/${doc.id}/roles`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ allowedRoles: nextRoles }),
      });
      if (resp.ok) {
        onRefresh();
      }
    } finally {
      setSavingDocId(null);
    }
  };

  const handleDelete = async (docId: string) => {
    const resp = await fetch(`/api/documents/${docId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (resp.ok) {
      if (selectedDocId === docId) {
        setSelectedDocId(null);
        setDocChunks([]);
      }
      onRefresh();
    }
  };

  const filteredDocs = documents.filter((d) => {
    const matchesSearch =
      !searchTerm.trim() ||
      d.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      d.code.toLowerCase().includes(searchTerm.toLowerCase()) ||
      d.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole =
      roleFilter === 'All' || d.allowedRoles.includes(roleFilter);
    return matchesSearch && matchesRole;
  });

  const tenantJobs = jobs.filter((j) => j.orgId === activeOrg.id);
  const selectedDoc = documents.find((d) => d.id === selectedDocId) ?? null;

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-[1360px] w-full mx-auto">
      {/* Page Title & Action */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Knowledge Base & Async Ingestion Queue
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage document-level RBAC access permissions for {activeOrg.name} and monitor real-time layout extraction, recursive chunking, and embedding jobs.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenUpload}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5" />
          Upload Document
        </button>
      </div>

      {/* Async Ingestion Worker Queue Section */}
      {tenantJobs.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Background Ingestion Worker Queue
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {tenantJobs.length} job{tenantJobs.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {tenantJobs.map((job) => (
              <div
                key={job.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {job.stage === 'indexed' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : job.stage === 'failed' ? (
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    ) : (
                      <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
                    )}
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {job.docTitle}
                    </span>
                    <span className="text-xs font-mono text-slate-400">
                      {job.fileName}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                    <span>{STAGE_LABEL[job.stage]}</span>
                    <span aria-hidden="true">·</span>
                    <span>Roles: {job.allowedRoles.join(', ')}</span>
                    {job.totalChunks > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {job.embeddedChunks}/{job.totalChunks} chunks embedded
                        </span>
                      </>
                    )}
                    {job.error && (
                      <span className="text-red-700 font-medium">{job.error}</span>
                    )}
                  </div>
                </div>

                <div className="w-44 shrink-0">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 mb-1">
                    <span>{job.stage}</span>
                    <span>{job.progressPercent}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        job.stage === 'failed'
                          ? 'bg-red-600'
                          : job.stage === 'indexed'
                          ? 'bg-emerald-600'
                          : 'bg-blue-700'
                      }`}
                      style={{ width: `${job.progressPercent}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Multi-Tenant Document Registry & Live RBAC Matrix */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter documents by code, title, or category..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['All', ...ALL_ROLES] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  roleFilter === r
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {filteredDocs.length === 0 ? (
          <div className="p-10 text-center">
            <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-700">
              No matching documents in {activeOrg.name}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Adjust your search filter or upload a new SOP / clinical guideline.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Code & Document</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Pages</th>
                  <th className="py-2.5 px-4 text-right">Chunks</th>
                  <th className="py-2.5 px-4">RBAC Role Matrix (Live Toggle)</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredDocs.map((doc) => {
                  const isExpanded = selectedDocId === doc.id;
                  return (
                    <tr
                      key={doc.id}
                      className={`hover:bg-slate-50/70 transition-colors ${
                        isExpanded ? 'bg-blue-50/30' : ''
                      }`}
                    >
                      <td className="py-3 px-5">
                        <div className="font-mono text-[11px] font-medium text-blue-700">
                          {doc.code}
                        </div>
                        <div className="text-[13px] font-medium text-slate-900 mt-0.5">
                          {doc.title}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {doc.fileName} · {doc.chunkSizeTokens} tok / {doc.overlapPercent}% overlap
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {doc.category}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {doc.pages.length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {doc.chunkCount}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          {ALL_ROLES.map((role) => {
                            const allowed = doc.allowedRoles.includes(role);
                            return (
                              <button
                                key={role}
                                type="button"
                                disabled={savingDocId === doc.id}
                                onClick={() => toggleDocRole(doc, role)}
                                title={
                                  allowed
                                    ? `Revoke ${role} access from ${doc.code}`
                                    : `Grant ${role} access to ${doc.code}`
                                }
                                className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                                  allowed
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-400 border-slate-200 hover:border-slate-300 hover:text-slate-700'
                                }`}
                              >
                                {role}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => inspectDocument(doc.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                              isExpanded
                                ? 'bg-blue-700 text-white border-blue-700'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <Eye className="w-3 h-3" />
                            <span>Chunks</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(doc.id)}
                            aria-label={`Delete ${doc.title}`}
                            className="p-1.5 rounded text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Chunk Inspector Panel */}
      {selectedDoc && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Chunk Inspector: {selectedDoc.code} — {selectedDoc.title}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Metadata attached to every vector chunk: orgId={selectedDoc.orgId} · allowedRoles=[{selectedDoc.allowedRoles.join(', ')}]
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDocId(null)}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Close Inspector
            </button>
          </div>

          {loadingChunks ? (
            <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading document chunks...
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {docChunks.map((chunk) => (
                <div key={chunk.id} className="px-5 py-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                    <span>
                      Chunk #{chunk.chunkIndex + 1} · Page {chunk.pageNumber} · {chunk.sectionTitle}
                    </span>
                    <span>
                      ~{chunk.tokenEstimate} tokens · chars {chunk.startOffset}–{chunk.endOffset}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {chunk.text}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
