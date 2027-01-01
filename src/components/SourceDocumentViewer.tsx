import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Lock,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
} from 'lucide-react';
import type { RetrievedChunk, StoredDocument } from '../types/rag';

interface SourceDocumentViewerProps {
  document: StoredDocument | null;
  activeCitation: RetrievedChunk | null;
  activeQuote?: string | null;
  allCitations: RetrievedChunk[];
  onSelectCitation: (citationIndex: number) => void;
  availableDocs: StoredDocument[];
  onSelectDocument: (docId: string) => void;
}

export const SourceDocumentViewer: React.FC<SourceDocumentViewerProps> = ({
  document,
  activeCitation,
  activeQuote,
  allCitations,
  onSelectCitation,
  availableDocs,
  onSelectDocument,
}) => {
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [viewMode, setViewMode] = useState<'highlighted' | 'pdf'>('highlighted');
  const highlightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeCitation) {
      setCurrentPage(activeCitation.pageNumber);
      setViewMode('highlighted');
    } else if (document) {
      setCurrentPage(1);
    }
  }, [activeCitation?.chunkId, activeQuote, document?.id]);

  useEffect(() => {
    if (highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeCitation?.chunkId, activeQuote, currentPage]);

  const pageData = useMemo(() => {
    if (!document) return null;
    return (
      document.pages.find((p) => p.pageNumber === currentPage) ??
      document.pages[0] ??
      null
    );
  }, [document, currentPage]);

  // Split the page text so we highlight the exact cited quote or chunk snippet cleanly
  const highlightedSegments = useMemo(() => {
    if (!pageData) return [];
    const content = pageData.content;
    if (
      !activeCitation ||
      activeCitation.docId !== document?.id ||
      activeCitation.pageNumber !== pageData.pageNumber
    ) {
      return [{ text: content, highlighted: false, isExactQuote: false }];
    }

    // Priority 1: Exact verbatim quote from Gemini Structured JSON Citations
    if (activeQuote && activeQuote.trim().length >= 12) {
      const q = activeQuote.trim();
      const qIdx = content.toLowerCase().indexOf(q.toLowerCase());
      if (qIdx >= 0) {
        return [
          { text: content.slice(0, qIdx), highlighted: false, isExactQuote: false },
          { text: content.slice(qIdx, qIdx + q.length), highlighted: true, isExactQuote: true },
          { text: content.slice(qIdx + q.length), highlighted: false, isExactQuote: false },
        ].filter((s) => s.text.length > 0);
      }
    }

    // Priority 2: Full retrieved chunk match
    const snippet = activeCitation.text.trim();
    const directIdx = content.indexOf(snippet);
    if (directIdx >= 0) {
      return [
        { text: content.slice(0, directIdx), highlighted: false, isExactQuote: false },
        { text: content.slice(directIdx, directIdx + snippet.length), highlighted: true, isExactQuote: false },
        { text: content.slice(directIdx + snippet.length), highlighted: false, isExactQuote: false },
      ].filter((s) => s.text.length > 0);
    }

    // Priority 3: Longest overlapping paragraph inside the page
    const snippetParagraphs = snippet
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length > 24);

    for (const para of snippetParagraphs) {
      const idx = content.indexOf(para);
      if (idx >= 0) {
        return [
          { text: content.slice(0, idx), highlighted: false, isExactQuote: false },
          { text: content.slice(idx, idx + para.length), highlighted: true, isExactQuote: false },
          { text: content.slice(idx + para.length), highlighted: false, isExactQuote: false },
        ].filter((s) => s.text.length > 0);
      }
    }

    return [{ text: content, highlighted: true, isExactQuote: false }];
  }, [pageData, activeCitation, activeQuote, document?.id]);

  if (!document) {
    return (
      <div className="h-full flex flex-col bg-slate-50 border-l border-slate-200">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-white flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Source Document Viewer</h2>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <FileText className="w-8 h-8 text-slate-300 mb-3" />
          <p className="text-sm font-medium text-slate-700 mb-1">
            No source document selected
          </p>
          <p className="text-xs text-slate-500 max-w-xs leading-relaxed">
            Run or Start a query and click any inline citation marker such as [1] to jump directly to the cited page and inspect the highlighted passage.
          </p>
        </div>
      </div>
    );
  }

  const totalPages = document.pages.length;

  return (
    <div className="h-full flex flex-col bg-[#F8FAFC] border-l border-slate-200 min-w-0">
      {/* Document Header Bar */}
      <div className="px-5 py-3 bg-white border-b border-slate-200 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
              <span className="font-medium text-slate-900">{document.code}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{document.category}</span>
            </div>
            <h2 className="text-sm font-semibold text-slate-900 truncate mt-0.5">
              {document.title}
            </h2>
          </div>

          {availableDocs.length > 1 && (
            <select
              aria-label="Inspect authorized document"
              value={document.id}
              onChange={(e) => onSelectDocument(e.target.value)}
              className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 max-w-[170px] truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {availableDocs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.title}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Access Metadata & Page Controls */}
        <div className="flex items-center justify-between gap-3 text-xs text-slate-500 pt-1 border-t border-slate-100">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">
              Allowed roles: {document.allowedRoles.join(' · ')}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {document.pdfBase64 && (
              <div className="flex items-center bg-slate-100 p-0.5 rounded-md">
                <button
                  type="button"
                  onClick={() => setViewMode('highlighted')}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    viewMode === 'highlighted'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Highlighted Text
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('pdf')}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    viewMode === 'pdf'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Raw PDF
                </button>
              </div>
            )}

            <div className="flex items-center gap-1 font-mono tabular-nums text-slate-700">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1 rounded hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1 text-[11px] whitespace-nowrap">
                Page {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-1 rounded hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Active Citation Selector Tabs (when query produced citations) */}
      {allCitations.length > 0 && (
        <div className="px-5 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
          <span className="text-[11px] font-medium text-slate-500 mr-1 whitespace-nowrap">
            Retrieved citations:
          </span>
          {allCitations.map((c) => {
            const isSelected = activeCitation?.citationIndex === c.citationIndex;
            return (
              <button
                key={c.chunkId}
                type="button"
                onClick={() => onSelectCitation(c.citationIndex)}
                className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                }`}
              >
                [{c.citationIndex}] {c.docCode} p.{c.pageNumber}
              </button>
            );
          })}
        </div>
      )}

      {/* Two-Stage Retrieval & Rerank Score Strip for Active Citation */}
      {activeCitation && activeCitation.docId === document.id && (
        <div className="px-5 py-3 bg-white border-b border-slate-200 shrink-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600">
            <span className="font-medium text-blue-700">
              Citation [{activeCitation.citationIndex}]
            </span>
            {activeCitation.rerankScore !== null && (
              <span>
                {activeCitation.rerankerProvider === 'cohere_rerank_v3.5'
                  ? 'Cohere Rerank v3.5'
                  : 'Cross-Encoder'}{' '}
                <strong className="text-slate-900">
                  {activeCitation.rerankScore.toFixed(2)}
                </strong>
              </span>
            )}
            <span>
              Dense <strong className="text-slate-900">{activeCitation.denseScore.toFixed(3)}</strong>
            </span>
            <span>
              BM25 <strong className="text-slate-900">{activeCitation.bm25Score.toFixed(2)}</strong>
            </span>
            <span className="inline-flex items-center gap-0.5">
              Rank #{activeCitation.stage1Rank} → #{activeCitation.finalRank}
              {activeCitation.rankDelta > 0 && (
                <span className="text-emerald-700 inline-flex items-center ml-0.5">
                  <ArrowUpRight className="w-3 h-3" />+{activeCitation.rankDelta}
                </span>
              )}
              {activeCitation.rankDelta < 0 && (
                <span className="text-amber-700 inline-flex items-center ml-0.5">
                  <ArrowDownRight className="w-3 h-3" />{activeCitation.rankDelta}
                </span>
              )}
              {activeCitation.rankDelta === 0 && (
                <Minus className="w-3 h-3 text-slate-400 ml-0.5" />
              )}
            </span>
          </div>

          {activeCitation.matchedTerms.length > 0 && (
            <div className="text-[11px] text-slate-500 truncate">
              BM25 lexical hits:{' '}
              <span className="font-mono text-slate-700">
                {activeCitation.matchedTerms.join(', ')}
              </span>
            </div>
          )}

          {activeCitation.rerankReason && (
            <p className="text-[12px] text-slate-600 leading-snug">
              Reranker note: {activeCitation.rerankReason}
            </p>
          )}
        </div>
      )}

      {/* Document Page Canvas */}
      <div className="flex-1 overflow-y-auto p-5">
        {viewMode === 'pdf' && document.pdfBase64 ? (
          <iframe
            title={`${document.title} PDF Viewer`}
            src={`data:application/pdf;base64,${document.pdfBase64}#page=${currentPage}`}
            className="w-full h-full min-h-[540px] bg-white border border-slate-200 rounded-lg"
          />
        ) : pageData ? (
          <div className="bg-white border border-slate-200 rounded-lg p-6 md:p-7 max-w-[740px] mx-auto">
            {/* Page Sheet Header */}
            <div className="flex items-center justify-between pb-3 mb-5 border-b border-slate-200 text-[11px] font-mono text-slate-500">
              <span>{document.fileName}</span>
              <span className="tabular-nums">
                Page {pageData.pageNumber} of {totalPages}
              </span>
            </div>

            <h3 className="text-base font-semibold text-slate-900 mb-4">
              {pageData.heading}
            </h3>

            <div className="space-y-3 text-[13.5px] leading-[1.7] text-slate-700 whitespace-pre-wrap font-sans">
              {highlightedSegments.map((seg, idx) =>
                seg.highlighted ? (
                  <div
                    key={idx}
                    ref={highlightRef}
                    className={`rounded-md px-3.5 py-2.5 text-slate-950 my-2 transition-colors ${
                      seg.isExactQuote
                        ? 'bg-amber-50/90 border border-amber-300'
                        : 'bg-blue-50/90 border border-blue-200'
                    }`}
                  >
                    <div
                      className={`text-[10px] font-mono font-medium mb-1 ${
                        seg.isExactQuote ? 'text-amber-800' : 'text-blue-700'
                      }`}
                    >
                      {seg.isExactQuote
                        ? `Verified Verbatim Quote [${activeCitation?.citationIndex}] · Page ${pageData.pageNumber}`
                        : `Cited Passage [${activeCitation?.citationIndex}] · Page ${pageData.pageNumber}`}
                    </div>
                    {seg.text}
                  </div>
                ) : (
                  <span key={idx}>{seg.text}</span>
                )
              )}
            </div>

            <div className="mt-8 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
              <span>Uploaded by {document.uploadedBy}</span>
              <span className="font-mono tabular-nums">
                {document.chunkSizeTokens} tok / {document.overlapPercent}% overlap
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
