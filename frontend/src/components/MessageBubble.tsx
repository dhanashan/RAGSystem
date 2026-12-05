import { useRef, useState } from "react";
import { ChatMessage } from "../hooks/useChat";
import { SafeMarkdown } from "./SafeMarkdown";
import { SourceCard } from "./SourceCard";

interface MessageBubbleProps {
  message: ChatMessage;
  onRegenerate: (id: string) => void;
  onFeedback: (id: string, vote: "up" | "down") => void;
}

export function MessageBubble({ message, onRegenerate, onFeedback }: MessageBubbleProps) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const cardRefs = useRef<Record<number, HTMLDivElement | null>>({});

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[68ch] rounded-lg border border-border bg-surface px-4 py-3 text-text">
          <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>
        </div>
      </div>
    );
  }

  const handleCite = (id: number) => {
    setSourcesOpen(true);
    setHighlightedId(id);
    window.setTimeout(() => {
      const el = cardRefs.current[id];
      el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      el?.focus();
    }, 30);
    window.setTimeout(() => setHighlightedId((cur) => (cur === id ? null : cur)), 2400);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in some non-HTTPS contexts
    }
  };

  const sources = message.sources ?? [];

  return (
    <div className="max-w-[68ch] space-y-3" aria-live="polite">
      {message.status === "searching" && (
        <p className="text-sm text-muted">Searching your documents...</p>
      )}

      {message.status === "error" && (
        <div
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
        >
          {message.error || "Could not complete the answer. Try asking again."}
        </div>
      )}

      {message.content && <SafeMarkdown text={message.content} onCite={handleCite} />}

      {message.status === "done" && (
        <div className="flex flex-wrap items-center gap-1 pt-1 text-xs text-muted">
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label="Copy answer"
            className="min-h-[36px] rounded px-2 py-1 hover:bg-surface hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={() => onRegenerate(message.id)}
            aria-label="Regenerate answer"
            className="min-h-[36px] rounded px-2 py-1 hover:bg-surface hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            Regenerate
          </button>
          <button
            type="button"
            onClick={() => onFeedback(message.id, "up")}
            aria-label="Helpful answer"
            aria-pressed={message.feedback === "up"}
            className={`min-h-[36px] rounded px-2 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
              message.feedback === "up" ? "bg-accent-soft text-accent" : "hover:bg-surface hover:text-text"
            }`}
          >
            Helpful
          </button>
          <button
            type="button"
            onClick={() => onFeedback(message.id, "down")}
            aria-label="Not helpful answer"
            aria-pressed={message.feedback === "down"}
            className={`min-h-[36px] rounded px-2 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
              message.feedback === "down" ? "bg-accent-soft text-accent" : "hover:bg-surface hover:text-text"
            }`}
          >
            Not helpful
          </button>
        </div>
      )}

      {sources.length > 0 && (
        <div className="border-t border-border pt-2">
          <button
            type="button"
            onClick={() => setSourcesOpen((v) => !v)}
            aria-expanded={sourcesOpen}
            className="inline-flex min-h-[36px] items-center gap-1.5 text-sm font-medium text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span>{sourcesOpen ? "▾" : "▸"}</span>
            <span>Sources ({sources.length})</span>
          </button>
          {sourcesOpen && (
            <div className="mt-2 space-y-2">
              {sources.map((src) => (
                <SourceCard
                  key={src.id}
                  source={src}
                  highlighted={highlightedId === src.id}
                  cardRef={(el) => {
                    cardRefs.current[src.id] = el;
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
