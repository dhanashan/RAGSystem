from typing import Literal

from pydantic import BaseModel, Field


class DocumentRecord(BaseModel):
    id: str
    name: str
    size: int
    chunk_count: int
    status: Literal["ready", "duplicate"] = "ready"
    sample_text: str = ""


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)


class SourceChunk(BaseModel):
    id: int
    doc_name: str
    page: int
    snippet: str
    score: float
