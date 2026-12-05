import { SourceChunk } from "../lib/api";

interface SourceCardProps {
  source: SourceChunk;
  highlighted: boolean;
  cardRef?: (el: HTMLDivElement | null) => void;
}

export function SourceCard({ source, highlighted, cardRef }: SourceCardProps) {
  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      className={`rounded-md border p-3 text-sm transition-colors focus:outline-none ${
        highlighted
          ? "border-accent bg-accent-soft ring-2 ring-accent/30"
          : "border-border bg-surface"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded bg-accent px-1.5 font-mono text-xs font-medium text-white">
            {source.id}
          </span>
          <span className="truncate font-medium text-text">{source.doc_name}</span>
        </div>
        <span className="shrink-0 font-mono text-xs text-muted">Page {source.page}</span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-muted">{source.snippet}</p>
    </div>
  );
}
