import { Fragment, ReactNode } from "react";

interface SafeMarkdownProps {
  text: string;
  onCite?: (id: number) => void;
}

function renderInline(line: string, onCite?: (id: number) => void): ReactNode[] {
  // Match inline code, bold, italic, or citation markers like [1]
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[\d+\])/g;
  const parts = line.split(tokenRe);
  return parts.map((part, i) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={i} className="rounded bg-bg px-1 py-0.5 font-mono text-[0.9em] text-text">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    const citeMatch = /^\[(\d+)\]$/.exec(part);
    if (citeMatch && onCite) {
      const num = Number(citeMatch[1]);
      return (
        <button
          key={i}
          type="button"
          onClick={() => onCite(num)}
          aria-label={`View source ${num}`}
          className="mx-0.5 inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded bg-accent-soft px-1.5 font-mono text-xs font-medium text-accent hover:bg-accent hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          [{num}]
        </button>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

export function SafeMarkdown({ text, onCite }: SafeMarkdownProps) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-3 leading-relaxed text-text">
      {blocks.map((block, bIdx) => {
        const trimmed = block.trim();
        if (!trimmed) return null;

        if (trimmed.startsWith("```") && trimmed.endsWith("```")) {
          const code = trimmed.replace(/^```[^\n]*\n?/, "").replace(/```$/, "");
          return (
            <pre
              key={bIdx}
              className="overflow-x-auto rounded-md border border-border bg-bg p-3 font-mono text-sm"
            >
              <code>{code}</code>
            </pre>
          );
        }

        const lines = trimmed.split("\n");
        const isBulletList = lines.every((l) => /^[-*]\s+/.test(l.trim()));
        if (isBulletList) {
          return (
            <ul key={bIdx} className="list-disc space-y-1 pl-5">
              {lines.map((l, lIdx) => (
                <li key={lIdx}>{renderInline(l.trim().replace(/^[-*]\s+/, ""), onCite)}</li>
              ))}
            </ul>
          );
        }

        const isOrderedList = lines.every((l) => /^\d+\.\s+/.test(l.trim()));
        if (isOrderedList) {
          return (
            <ol key={bIdx} className="list-decimal space-y-1 pl-5">
              {lines.map((l, lIdx) => (
                <li key={lIdx}>{renderInline(l.trim().replace(/^\d+\.\s+/, ""), onCite)}</li>
              ))}
            </ol>
          );
        }

        return (
          <p key={bIdx}>
            {lines.map((l, lIdx) => (
              <Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInline(l, onCite)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
