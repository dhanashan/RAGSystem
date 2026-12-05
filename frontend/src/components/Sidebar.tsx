import { DocumentRecord } from "../lib/api";
import { UploadItem } from "../hooks/useDocuments";
import { UploadZone } from "./UploadZone";

interface SidebarProps {
  documents: DocumentRecord[];
  uploads: UploadItem[];
  loading: boolean;
  loadError: string | null;
  openMobile: boolean;
  onCloseMobile: () => void;
  onUpload: (files: FileList | File[]) => void;
  onRetry: (tempId: string) => void;
  onDismiss: (tempId: string) => void;
  onDelete: (id: string) => void;
  onRefresh: () => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function Sidebar({
  documents,
  uploads,
  loading,
  loadError,
  openMobile,
  onCloseMobile,
  onUpload,
  onRetry,
  onDismiss,
  onDelete,
  onRefresh,
}: SidebarProps) {
  const content = (
    <div className="flex h-full flex-col bg-surface">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-text">
          Documents <span className="font-mono text-xs text-muted">({documents.length})</span>
        </h2>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close documents drawer"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent md:hidden"
        >
          ✕
        </button>
      </div>

      {(documents.length > 0 || uploads.length > 0) && (
        <div className="border-b border-border p-4">
          <UploadZone
            uploads={uploads}
            onUpload={onUpload}
            onRetry={onRetry}
            onDismiss={onDismiss}
          />
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {loading ? (
          <div className="space-y-2" aria-label="Loading documents">
            <div className="h-14 animate-pulse rounded-md border border-border bg-bg" />
            <div className="h-14 animate-pulse rounded-md border border-border bg-bg" />
          </div>
        ) : loadError ? (
          <div className="rounded-md border border-border bg-bg p-3 text-sm">
            <p className="text-red-600 dark:text-red-400">{loadError}</p>
            <button
              type="button"
              onClick={onRefresh}
              className="mt-2 text-xs font-medium text-accent underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              Try again
            </button>
          </div>
        ) : documents.length === 0 ? (
          <div className="rounded-md border border-dashed border-border bg-bg p-4 text-center">
            <p className="text-sm font-medium text-text">No documents yet</p>
            <p className="mt-1 text-xs text-muted">
              Upload a file in the main panel to start asking questions.
            </p>
          </div>
        ) : (
          <ul className="space-y-2" aria-label="Uploaded documents">
            {documents.map((doc) => (
              <li
                key={doc.id}
                className="flex items-start justify-between gap-2 rounded-md border border-border bg-bg p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text" title={doc.name}>
                    {doc.name}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-muted">
                    {formatSize(doc.size)} · {doc.chunk_count} chunks
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(doc.id)}
                  aria-label={`Delete ${doc.name}`}
                  className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-xs text-muted hover:text-red-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent dark:hover:text-red-400"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-72 shrink-0 border-r border-border md:block">{content}</aside>
      {openMobile && (
        <div className="fixed inset-0 z-40 flex md:hidden" role="dialog" aria-modal="true" aria-label="Documents">
          <div className="fixed inset-0 bg-black/40" onClick={onCloseMobile} />
          <div className="relative z-10 h-full w-80 max-w-[85vw] border-r border-border">
            {content}
          </div>
        </div>
      )}
    </>
  );
}
