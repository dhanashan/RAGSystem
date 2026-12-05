import { useCallback, useRef, useState } from "react";
import { ChatTurn, SourceChunk, streamChat } from "../lib/api";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: SourceChunk[];
  status?: "searching" | "streaming" | "done" | "error";
  error?: string;
  feedback?: "up" | "down";
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const runQuestion = useCallback(
    async (question: string, baseMessages: ChatMessage[]) => {
      const assistantId = `a-${Date.now()}`;
      const history: ChatTurn[] = baseMessages
        .filter((m) => m.status !== "error" && m.content.trim().length > 0)
        .map((m) => ({ role: m.role, content: m.content }));

      const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", content: question };
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        sources: [],
        status: "searching",
      };

      setMessages([...baseMessages, userMsg, assistantMsg]);
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      const patchAssistant = (patch: Partial<ChatMessage>) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, ...patch } : m)),
        );
      };

      try {
        await streamChat(
          question,
          history,
          {
            onSources: (sources) => patchAssistant({ sources }),
            onToken: (text) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, status: "streaming", content: m.content + text }
                    : m,
                ),
              );
            },
            onDone: () => patchAssistant({ status: "done" }),
            onError: (message) => patchAssistant({ status: "error", error: message }),
          },
          controller.signal,
        );
        patchAssistant({ status: "done" });
      } catch (err) {
        if (controller.signal.aborted) {
          patchAssistant({ status: "done" });
        } else {
          const message = err instanceof Error ? err.message : "Could not get an answer.";
          patchAssistant({ status: "error", error: message });
        }
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
      }
    },
    [],
  );

  const ask = useCallback(
    (question: string) => {
      const trimmed = question.trim();
      if (!trimmed || isStreaming) return;
      void runQuestion(trimmed, messages);
    },
    [isStreaming, messages, runQuestion],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const regenerate = useCallback(
    (assistantId: string) => {
      if (isStreaming) return;
      const idx = messages.findIndex((m) => m.id === assistantId);
      if (idx <= 0) return;
      const userMsg = messages[idx - 1];
      if (userMsg.role !== "user") return;
      void runQuestion(userMsg.content, messages.slice(0, idx - 1));
    },
    [isStreaming, messages, runQuestion],
  );

  const setFeedback = useCallback((id: string, vote: "up" | "down") => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === id ? { ...m, feedback: m.feedback === vote ? undefined : vote } : m,
      ),
    );
  }, []);

  return { messages, isStreaming, ask, stop, regenerate, setFeedback };
}
