import React from 'react';

interface CitationTextProps {
  text: string;
  activeCitation: number | null;
  maxCitation: number;
  onSelectCitation: (citationIndex: number) => void;
}

/**
 * Renders grounded markdown prose (paragraphs, bullet lists, bold, inline code)
 * and turns inline citation markers like [1] or [2] into interactive buttons
 * linked directly to the split-screen source document viewer.
 */
export const CitationText: React.FC<CitationTextProps> = ({
  text,
  activeCitation,
  maxCitation,
  onSelectCitation,
}) => {
  const renderInline = (line: string, keyPrefix: string): React.ReactNode[] => {
    // Split on inline citations [1], bold **...**, and inline code `...`
    const tokenRegex = /(\[\d+\]|\*\*[^*]+\*\*|`[^`]+`)/g;
    const parts = line.split(tokenRegex);

    return parts.map((part, idx) => {
      const key = `${keyPrefix}-${idx}`;

      const citeMatch = part.match(/^\[(\d+)\]$/);
      if (citeMatch) {
        const num = Number(citeMatch[1]);
        if (num >= 1 && num <= maxCitation) {
          const isActive = activeCitation === num;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectCitation(num)}
              title={`Jump to source passage [${num}]`}
              className={`inline-flex items-center justify-center mx-0.5 px-1.5 py-0.5 text-[11px] font-mono font-medium rounded transition-colors align-baseline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isActive
                  ? 'bg-blue-700 text-white'
                  : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
              }`}
            >
              [{num}]
            </button>
          );
        }
      }

      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={key} className="font-semibold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        );
      }

      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code
            key={key}
            className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[12px] border border-slate-200"
          >
            {part.slice(1, -1)}
          </code>
        );
      }

      return <React.Fragment key={key}>{part}</React.Fragment>;
    });
  };

  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const currentItems = [...listItems];
    listItems = [];
    blocks.push(
      <ul key={`list-${blockKey++}`} className="space-y-1.5 pl-4 list-disc marker:text-slate-400">
        {currentItems.map((item, idx) => (
          <li key={`li-${idx}`} className="text-[14px] leading-relaxed text-slate-800">
            {renderInline(item, `li-${blockKey}-${idx}`)}
          </li>
        ))}
      </ul>
    );
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
      continue;
    }

    flushList();

    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4 key={`h4-${blockKey++}`} className="text-[14px] font-semibold text-slate-900 pt-1">
          {renderInline(trimmed.slice(4), `h4-${blockKey}`)}
        </h4>
      );
    } else if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3 key={`h3-${blockKey++}`} className="text-[15px] font-semibold text-slate-900 pt-1">
          {renderInline(trimmed.slice(3), `h3-${blockKey}`)}
        </h3>
      );
    } else {
      blocks.push(
        <p key={`p-${blockKey++}`} className="text-[14px] leading-relaxed text-slate-800">
          {renderInline(trimmed, `p-${blockKey}`)}
        </p>
      );
    }
  }

  flushList();

  return <div className="space-y-2.5">{blocks}</div>;
};
