export interface DocumentRecord {
  id: string;
  name: string;
  size: number;
  chunk_count: number;
  status: "ready" | "duplicate";
  sample_text?: string;
}

export interface SourceChunk {
  id: number;
  doc_name: string;
  page: number;
  snippet: string;
  score: number;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export async function fetchDocuments(): Promise<DocumentRecord[]> {
  const res = await fetch("/api/documents");
  if (!res.ok) {
    throw new Error(await readErrorDetail(res, "Could not load your documents."));
  }
  return res.json() as Promise<DocumentRecord[]>;
}

export function uploadDocument(
  file: File,
  onProgress: (pct: number) => void,
): Promise<DocumentRecord> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as DocumentRecord[];
          if (parsed.length > 0) {
            resolve(parsed[0]);
            return;
          }
          reject(new Error("Server returned an empty document list."));
        } catch {
          reject(new Error("Received an unreadable response from the server."));
        }
        return;
      }
      try {
        const body = JSON.parse(xhr.responseText) as { detail?: string };
        reject(new Error(body.detail || `Upload failed (${xhr.status}).`));
      } catch {
        reject(new Error(`Upload failed (${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error while uploading. Check that the backend is running."));

    const form = new FormData();
    form.append("files", file);
    xhr.send(form);
  });
}

export async function deleteDocument(id: string): Promise<void> {
  const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) {
    throw new Error(await readErrorDetail(res, "Could not delete document."));
  }
}

export interface StreamHandlers {
  onSources: (sources: SourceChunk[]) => void;
  onToken: (text: string) => void;
  onDone: () => void;
  onError: (message: string) => void;
}

export async function streamChat(
  question: string,
  history: ChatTurn[],
  handlers: StreamHandlers,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, history }),
    signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(await readErrorDetail(res, "Could not start the chat response."));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";

    for (const block of blocks) {
      let eventName = "message";
      let dataLine = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLine += line.slice(5).trim();
      }
      if (!dataLine) continue;

      const parsed = JSON.parse(dataLine) as unknown;
      if (eventName === "sources") handlers.onSources(parsed as SourceChunk[]);
      else if (eventName === "token") handlers.onToken((parsed as { text: string }).text);
      else if (eventName === "done") handlers.onDone();
      else if (eventName === "error") handlers.onError((parsed as { message: string }).message);
    }
  }
}

async function readErrorDetail(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: string };
    return body.detail || fallback;
  } catch {
    return fallback;
  }
}
