import { ChangeEvent, DragEvent, useRef, useState } from "react";
import { UploadItem } from "../hooks/useDocuments";

interface UploadZoneProps {
  uploads: UploadItem[];
  onUpload: (files: FileList | File[]) => void;
  onRetry: (tempId: string) => void;
  onDismiss: (tempId: string) => void;
  prominent?: boolean;
}

export function UploadZone({
  uploads,
  onUpload,
  onRetry,
  onDismiss,
  prominent = false,
}: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length > 0) {
      onUpload(e.dataTransfer.files);
    }
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onUpload(e.target.files);
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-lg border border-dashed transition-colors ${
          prominent ? "p-8 text-center" : "p-4 text-center"
        } ${
          dragging
            ? "border-accent bg-accent-soft"
            : "border-border bg-surface hover:border-muted"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.md"
          onChange={handleChange}
          className="sr-only"
          aria-label="Choose files to upload"
        />
        <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent">
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
        </div>
        <p className={prominent ? "text-base font-medium text-text" : "text-sm font-medium text-text"}>
          {dragging ? "Drop files to upload" : "Drop PDF, DOCX, TXT, or MD files"}
        </p>
        <p className="mt-1 text-xs text-muted">Up to 20 MB per file</p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Upload files
        </button>
      </div>

      {uploads.length > 0 && (
        <ul className="space-y-2" aria-label="Upload progress">
          {uploads.map((item) => (
            <li
              key={item.tempId}
              className="rounded-md border border-border bg-surface p-2.5 text-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-text">{item.name}</span>
                {item.status !== "failed" && (
                  <span className="shrink-0 font-mono text-xs text-muted">
                    {item.status === "processing" ? "Processing..." : `${item.progress}%`}
                  </span>
                )}
              </div>
              {item.status !== "failed" ? (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded bg-border">
                  <div
                    className="h-full bg-accent transition-all"
                    style={{ width: `${item.status === "processing" ? 100 : item.progress}%` }}
                  />
                </div>
              ) : (
                <div className="mt-1.5 space-y-2">
                  <p className="text-xs text-red-600 dark:text-red-400">{item.error}</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onRetry(item.tempId)}
                      className="min-h-[36px] rounded border border-border px-2.5 py-1 text-xs font-medium text-text hover:bg-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismiss(item.tempId)}
                      className="min-h-[36px] rounded px-2 py-1 text-xs text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
