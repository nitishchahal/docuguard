import React, { useState } from 'react';
import { Upload, X, FileText } from 'lucide-react';
import type { Organization, UserRole } from '../types/rag';

interface UploadDocumentModalProps {
  authToken: string;
  open: boolean;
  organizations: Organization[];
  activeOrgId: string;
  onClose: () => void;
  onIngested: () => void;
}

const ALL_ROLES: UserRole[] = ['Admin', 'Clinician', 'HR', 'Intern'];

export const UploadDocumentModal: React.FC<UploadDocumentModalProps> = ({
  authToken,
  open,
  organizations,
  activeOrgId,
  onClose,
  onIngested,
}) => {
  const [orgId, setOrgId] = useState(activeOrgId);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState('Clinical Protocol');
  const [allowedRoles, setAllowedRoles] = useState<UserRole[]>(['Admin', 'Clinician']);
  const [chunkSizeTokens, setChunkSizeTokens] = useState(180);
  const [overlapPercent, setOverlapPercent] = useState(15);
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('text/markdown');
  const [pdfBase64, setPdfBase64] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const toggleRole = (role: UserRole) => {
    setAllowedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setFileName(file.name);
    if (!title) {
      setTitle(file.name.replace(/\.(pdf|md|txt)$/i, '').replace(/[_-]+/g, ' '));
    }
    if (!code) {
      setCode(`SOP-${Math.floor(100 + Math.random() * 899)}`);
    }

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      setMimeType('application/pdf');
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result ?? '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setPdfBase64(base64);
        setRawText('');
      };
      reader.readAsDataURL(file);
    } else {
      setMimeType(file.type || 'text/markdown');
      setPdfBase64(undefined);
      const reader = new FileReader();
      reader.onload = () => {
        setRawText(String(reader.result ?? ''));
      };
      reader.readAsText(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Please enter a document title.');
      return;
    }
    if (allowedRoles.length === 0) {
      setError('Select at least one authorized role.');
      return;
    }
    if (!pdfBase64 && !rawText.trim()) {
      setError('Upload a PDF/Markdown file or paste document content below.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/documents/ingest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          orgId,
          title: title.trim(),
          code: code.trim() || `SOP-${Math.floor(100 + Math.random() * 899)}`,
          category,
          allowedRoles,
          chunkSizeTokens,
          overlapPercent,
          fileName: fileName || `${code.trim() || 'protocol'}.md`,
          mimeType,
          rawText: pdfBase64 ? undefined : rawText,
          pdfBase64,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to enqueue ingestion job.');
      }
      setTitle('');
      setCode('');
      setRawText('');
      setFileName('');
      setPdfBase64(undefined);
      onIngested();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-modal-title"
        className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="upload-modal-title" className="text-base font-semibold text-slate-900">
              Ingest Document into Async Pipeline
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Extracts pages with layout awareness, chunks with overlap, tags RBAC permissions, and embeds via gemini-embedding-2.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Target Organization (Tenant)
              </label>
              <select
                value={orgId}
                onChange={(e) => setOrgId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {organizations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Document Code
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. SOP-CLN-512"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Document Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Pediatric Triage & Escalation Protocol"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <option value="Clinical Protocol">Clinical Protocol</option>
                <option value="Pharmacy & DEA Compliance">Pharmacy & DEA Compliance</option>
                <option value="Confidential HR & Legal">Confidential HR & Legal</option>
                <option value="Security & Compliance">Security & Compliance</option>
                <option value="Lab Operations">Lab Operations</option>
              </select>
            </div>
          </div>

          {/* RBAC Role Permissions */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Document-Level RBAC Access (Authorized Roles)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {ALL_ROLES.map((role) => {
                const active = allowedRoles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => toggleRole(role)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {role}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Unselected roles are strictly blocked before vector similarity and BM25 scoring execute.
            </p>
          </div>

          {/* Chunking Parameters */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Chunk Size (tokens): <span className="font-mono tabular-nums">{chunkSizeTokens}</span>
              </label>
              <input
                type="range"
                min={100}
                max={512}
                step={20}
                value={chunkSizeTokens}
                onChange={(e) => setChunkSizeTokens(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Chunk Overlap: <span className="font-mono tabular-nums">{overlapPercent}%</span>
              </label>
              <input
                type="range"
                min={0}
                max={30}
                step={5}
                value={overlapPercent}
                onChange={(e) => setOverlapPercent(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>
          </div>

          {/* File Picker */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Upload PDF, Markdown, or Text File
            </label>
            <label className="flex items-center justify-center gap-2.5 px-4 py-4 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100/80 transition-colors cursor-pointer">
              <Upload className="w-4 h-4 text-slate-500" />
              <span className="text-xs font-medium text-slate-700">
                {fileName ? `Selected: ${fileName}` : 'Choose a .pdf, .md, or .txt file'}
              </span>
              <input
                type="file"
                accept=".pdf,.md,.txt,text/markdown,text/plain,application/pdf"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          {/* Or Paste Markdown */}
          {!pdfBase64 ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Or Paste Protocol Text (separate pages with <code className="font-mono">---</code>)
              </label>
              <textarea
                rows={6}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={'# Section 1: Procedure Overview\nPaste clinical SOP or policy text here...\n\n---\n\n# Section 2: Escalation Thresholds\n...'}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
          ) : (
            <div className="flex items-center justify-between p-3 rounded-md bg-blue-50 border border-blue-200 text-xs text-blue-900">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-700" />
                <span>PDF loaded ({fileName}) — ready for layout-aware page extraction and embedding.</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPdfBase64(undefined);
                  setFileName('');
                }}
                className="text-blue-700 hover:underline font-medium"
              >
                Remove
              </button>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'Queuing Job...' : 'Queue Ingestion Job'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
