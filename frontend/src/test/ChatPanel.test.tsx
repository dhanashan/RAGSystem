import { fireEvent, render, screen } from "@testing-library/react";
import { ChatPanel } from "../components/ChatPanel";
import { ChatMessage } from "../hooks/useChat";
import { DocumentRecord } from "../lib/api";

const sampleDoc: DocumentRecord = {
  id: "abc123",
  name: "handbook.md",
  size: 1024,
  chunk_count: 3,
  status: "ready",
};

const baseProps = {
  uploads: [],
  isStreaming: false,
  onAsk: vi.fn(),
  onStop: vi.fn(),
  onRegenerate: vi.fn(),
  onFeedback: vi.fn(),
  onUpload: vi.fn(),
  onRetryUpload: vi.fn(),
  onDismissUpload: vi.fn(),
};

describe("ChatPanel", () => {
  it("shows upload prompt when no documents exist", () => {
    render(<ChatPanel {...baseProps} documents={[]} messages={[]} />);
    expect(screen.getByText(/upload your documents to start/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/upload a document first/i)).toBeDisabled();
  });

  it("shows starter questions when documents exist and no messages yet", () => {
    const onAsk = vi.fn();
    render(<ChatPanel {...baseProps} onAsk={onAsk} documents={[sampleDoc]} messages={[]} />);
    const starter = screen.getByRole("button", { name: /main points in handbook/i });
    fireEvent.click(starter);
    expect(onAsk).toHaveBeenCalledWith("What are the main points in handbook?");
  });

  it("shows searching status and expands source card when citation chip is clicked", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const messages: ChatMessage[] = [
      { id: "u1", role: "user", content: "How many days?" },
      {
        id: "a1",
        role: "assistant",
        content: "Employees get 20 days [1].",
        status: "done",
        sources: [
          {
            id: 1,
            doc_name: "handbook.md",
            page: 2,
            snippet: "Full-time employees receive 20 days of paid vacation.",
            score: 0.92,
          },
        ],
      },
    ];

    render(<ChatPanel {...baseProps} documents={[sampleDoc]} messages={messages} />);

    // Sources collapsed initially
    expect(screen.queryByText(/Full-time employees receive 20 days/)).not.toBeInTheDocument();

    // Clicking [1] expands Sources and shows the snippet
    fireEvent.click(screen.getByRole("button", { name: "View source 1" }));
    expect(screen.getByText(/Full-time employees receive 20 days/)).toBeInTheDocument();
    expect(screen.getByText("Page 2")).toBeInTheDocument();
  });

  it("shows stop button while streaming", () => {
    const messages: ChatMessage[] = [
      { id: "u1", role: "user", content: "Hi" },
      { id: "a1", role: "assistant", content: "", status: "searching" },
    ];
    render(
      <ChatPanel {...baseProps} documents={[sampleDoc]} messages={messages} isStreaming={true} />,
    );
    expect(screen.getByText("Searching your documents...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop generating" })).toBeInTheDocument();
  });
});
