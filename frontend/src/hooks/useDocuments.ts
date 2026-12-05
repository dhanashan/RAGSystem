import { useCallback, useEffect, useState } from "react";
import {
  deleteDocument,
  DocumentRecord,
  fetchDocuments,
  uploadDocument,
} from "../lib/api";

export interface UploadItem {
  tempId: string;
  file: File;
  name: string;
  progress: number;
  status: "uploading" | "processing" | "failed";
  error?: string;
}

export function useDocuments() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setDocuments(await fetchDocuments());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load documents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runUpload = useCallback(
    async (item: UploadItem) => {
      try {
        const record = await uploadDocument(item.file, (pct) => {
          setUploads((prev) =>
            prev.map((u) =>
              u.tempId === item.tempId
                ? { ...u, progress: pct, status: pct >= 100 ? "processing" : "uploading" }
                : u,
            ),
          );
        });
        setUploads((prev) => prev.filter((u) => u.tempId !== item.tempId));
        setDocuments((prev) =>
          prev.some((d) => d.id === record.id) ? prev : [...prev, record],
        );
        showToast(record.status === "duplicate" ? "Already uploaded" : "Uploaded");
      } catch (err) {
        const message = err instanceof Error ? err.message : "Upload failed.";
        setUploads((prev) =>
          prev.map((u) =>
            u.tempId === item.tempId ? { ...u, status: "failed", error: message } : u,
          ),
        );
      }
    },
    [showToast],
  );

  const uploadFiles = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files);
      const newItems: UploadItem[] = list.map((file) => ({
        tempId: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        name: file.name,
        progress: 0,
        status: "uploading",
      }));
      setUploads((prev) => [...prev, ...newItems]);
      newItems.forEach((item) => void runUpload(item));
    },
    [runUpload],
  );

  const retryUpload = useCallback(
    (tempId: string) => {
      const target = uploads.find((u) => u.tempId === tempId);
      if (!target) return;
      const reset: UploadItem = { ...target, status: "uploading", progress: 0, error: undefined };
      setUploads((prev) => prev.map((u) => (u.tempId === tempId ? reset : u)));
      void runUpload(reset);
    },
    [uploads, runUpload],
  );

  const dismissUpload = useCallback((tempId: string) => {
    setUploads((prev) => prev.filter((u) => u.tempId !== tempId));
  }, []);

  const removeDocument = useCallback(
    async (id: string) => {
      await deleteDocument(id);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      showToast("Deleted");
    },
    [showToast],
  );

  return {
    documents,
    uploads,
    loading,
    loadError,
    toast,
    refresh,
    uploadFiles,
    retryUpload,
    dismissUpload,
    removeDocument,
  };
}
