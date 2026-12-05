import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { ChatMessage } from "../hooks/useChat";
import { UploadItem } from "../hooks/useDocuments";
import { DocumentRecord } from "../lib/api";
import { MessageBubble } from "./MessageBubble";
import { UploadZone } from "./UploadZone";

interface ChatPanelProps {
  documents: DocumentRecord[];
  uploads: UploadItem[];
  messages: ChatMessage[];
  isStreaming: boolean;
  onAsk: (question: string) => void;
  onStop: () => void;
  onRegenerate: (id: string) => void;
  onFeedback: (id: string, vote: "up" | "down") => void;
  onUpload: (files: FileList | File[]) => void;
  onRetryUpload: (tempId: string) => void;
  onDismissUpload: (tempId: string) => void;
}

function buildStarterQuestions(docs: DocumentRecord[]): string[] {
  if (docs.length === 0) return [];
  const first = docs[0].name.replace(/\.[^.]+$/, "");
  const second = docs[1]?.name.replace(/\.[^.]+$/, "");
  return [
    `What are the main points in ${first}?`,
    second
      ? `How do ${first} and ${second} relate?`
      : `What key numbers or dates appear in ${first}?`,
    `Are there any action items or deadlines in my documents?`,
  ];
}

export function ChatPanel({
  documents,
  uploads,
  messages,
  isStreaming,
  onAsk,
  onStop,
  onRegenerate,
  onFeedback,
  onUpload,
  onRetryUpload,
  onDismissUpload,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const hasDocs = documents.length > 0;
  const starters = useMemo(() => buildStarterQuestions(documents), [documents]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!hasDocs || isStreaming || !input.trim()) return;
    onAsk(input);
    setInput("");
    stickToBottom.current = true;
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-6 sm:px-8"
      >
        <div className="mx-auto max-w-3xl space-y-6">
          {!hasDocs ? (
            <div className="mx-auto max-w-md pt-8 text-center">
              <h2 className="text-lg font-semibold text-text">Upload your documents to start</h2>
              <p className="mt-1 text-sm text-muted">
                Ask questions and get answers with clickable page citations.
              </p>
              <div className="mt-6 text-left">
                <UploadZone
                  uploads={uploads}
                  onUpload={onUpload}
                  onRetry={onRetryUpload}
                  onDismiss={onDismissUpload}
                  prominent
                />
              </div>
            </div>
          ) : messages.length === 0 ? (
            <div className="pt-8">
              <h2 className="text-lg font-semibold text-text">Ask a question</h2>
              <p className="mt-1 text-sm text-muted">
                Answers come only from your uploaded files. Try one of these:
              </p>
              <div className="mt-4 flex flex-col items-start gap-2">
                {starters.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onAsk(q)}
                    className="min-h-[44px] rounded-md border border-border bg-surface px-3.5 py-2 text-left text-sm text-text hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                onRegenerate={onRegenerate}
                onFeedback={onFeedback}
              />
            ))
          )}
        </div>
      </div>

      <form onSubmit={submit} className="border-t border-border bg-surface px-4 py-3 sm:px-8">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <label htmlFor="chat-input" className="sr-only">
            Ask a question about your documents
          </label>
          <textarea
            id="chat-input"
            rows={1}
            value={input}
            disabled={!hasDocs}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              hasDocs
                ? "Ask a question about your documents..."
                : "Upload a document first to ask questions"
            }
            className="min-h-[44px] max-h-36 flex-1 resize-none rounded-md border border-border bg-bg px-3 py-2.5 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              className="min-h-[44px] shrink-0 rounded-md border border-border bg-bg px-4 py-2 text-sm font-medium text-text hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              Stop generating
            </button>
          ) : (
            <button
              type="submit"
              disabled={!hasDocs || !input.trim()}
              className="min-h-[44px] shrink-0 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
