import json
import logging
from collections.abc import AsyncIterator

import httpx

from app.config import Settings
from app.prompts import NOT_FOUND_MESSAGE, SYSTEM_PROMPT, USER_TEMPLATE, format_numbered_chunks
from app.schemas import ChatTurn

logger = logging.getLogger(__name__)


def sse_event(event: str, data: dict | list) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


async def stream_answer(
    question: str,
    history: list[ChatTurn],
    chunks: list[dict],
    settings: Settings,
    transport: httpx.AsyncBaseTransport | None = None,
) -> AsyncIterator[str]:
    """Stream sources, LLM tokens, and done/error events as SSE."""
    sources_payload = [
        {k: c[k] for k in ("id", "doc_name", "page", "snippet", "score")} for c in chunks
    ]
    yield sse_event("sources", sources_payload)

    if not chunks:
        yield sse_event("token", {"text": NOT_FOUND_MESSAGE})
        yield sse_event("done", {"usage": {}})
        return

    api_key = settings.groq_api_key or settings.grok_api_key
    if not api_key:
        yield sse_event(
            "error",
            {
                "message": (
                    "Groq API key is missing. Set GROQ_API_KEY in .env and restart the server."
                )
            },
        )
        return

    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    messages.extend({"role": t.role, "content": t.content} for t in history[-10:])
    messages.append(
        {
            "role": "user",
            "content": USER_TEMPLATE.format(
                numbered_chunks=format_numbered_chunks(chunks),
                question=question,
            ),
        }
    )

    payload = {
        "model": settings.llm_model,
        "messages": messages,
        "stream": True,
        "stream_options": {"include_usage": True},
        "max_tokens": 1024,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    try:
        usage: dict[str, int] = {}
        async with httpx.AsyncClient(timeout=60.0, transport=transport) as client:
            async with client.stream(
                "POST", settings.llm_base_url, headers=headers, json=payload
            ) as res:
                if res.status_code in (401, 403):
                    yield sse_event(
                        "error",
                        {"message": "LLM API key was rejected. Check GROQ_API_KEY in .env."},
                    )
                    return
                if res.status_code >= 400:
                    logger.warning("LLM API HTTP %s", res.status_code)
                    yield sse_event(
                        "error",
                        {
                            "message": (
                                "Could not reach the language model. Check your API key, "
                                "model name, and connection."
                            )
                        },
                    )
                    return

                async for line in res.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    raw = line[5:].strip()
                    if not raw or raw == "[DONE]":
                        continue
                    event = json.loads(raw)
                    if event.get("usage"):
                        usage = {
                            "input_tokens": int(event["usage"].get("prompt_tokens", 0)),
                            "output_tokens": int(event["usage"].get("completion_tokens", 0)),
                        }
                    choices = event.get("choices") or []
                    if choices:
                        delta = choices[0].get("delta", {}).get("content")
                        if delta:
                            yield sse_event("token", {"text": delta})

        yield sse_event("done", {"usage": usage})
    except httpx.HTTPError as exc:
        logger.warning("Grok network error: %s", exc)
        yield sse_event(
            "error",
            {"message": "Could not reach Grok. Check your connection and try again."},
        )
    except Exception as exc:
        logger.exception("Unexpected error during streaming: %s", exc)
        yield sse_event("error", {"message": "Answer generation failed. Try asking again."})
