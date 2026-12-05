import { useEffect, useState } from "react";
import { ChatPanel } from "./components/ChatPanel";
import { Sidebar } from "./components/Sidebar";
import { useChat } from "./hooks/useChat";
import { useDocuments } from "./hooks/useDocuments";

export default function App() {
  const docs = useDocuments();
  const chat = useChat();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem("theme") === "dark");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("theme", dark ? "dark" : "light");
  }, [dark]);

  return (
    <div className="flex h-full flex-col bg-bg text-text">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-surface px-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open documents"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border text-sm text-text hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent md:hidden"
          >
            Files
          </button>
          <h1 className="text-base font-semibold tracking-tight text-text">DocChat</h1>
        </div>

        <button
          type="button"
          onClick={() => setDark((d) => !d)}
          aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
          className="inline-flex min-h-[44px] items-center rounded-md border border-border px-3 text-sm text-text hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {dark ? "Light mode" : "Dark mode"}
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <Sidebar
          documents={docs.documents}
          uploads={docs.uploads}
          loading={docs.loading}
          loadError={docs.loadError}
          openMobile={drawerOpen}
          onCloseMobile={() => setDrawerOpen(false)}
          onUpload={docs.uploadFiles}
          onRetry={docs.retryUpload}
          onDismiss={docs.dismissUpload}
          onDelete={(id) => void docs.removeDocument(id)}
          onRefresh={() => void docs.refresh()}
        />
        <ChatPanel
          documents={docs.documents}
          uploads={docs.uploads}
          messages={chat.messages}
          isStreaming={chat.isStreaming}
          onAsk={chat.ask}
          onStop={chat.stop}
          onRegenerate={chat.regenerate}
          onFeedback={chat.setFeedback}
          onUpload={docs.uploadFiles}
          onRetryUpload={docs.retryUpload}
          onDismissUpload={docs.dismissUpload}
        />
      </div>

      {docs.toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 right-4 z-50 rounded-md border border-border bg-surface px-3.5 py-2 text-sm font-medium text-text shadow-sm"
        >
          {docs.toast}
        </div>
      )}
    </div>
  );
}
