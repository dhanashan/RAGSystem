import io

import docx
import pytest

from app.ingest import IngestionError, chunk_text, extract_pages, sanitize_filename, validate_file


def test_chunk_text_empty():
    assert chunk_text("", 800, 120) == []
    assert chunk_text("   \n\n  ", 800, 120) == []


def test_chunk_text_respects_boundaries_and_overlap():
    p1 = "First paragraph has several words. Second sentence here."
    p2 = "Second paragraph continues the thought with more words."
    p3 = "Third paragraph wraps up the section cleanly."
    chunks = chunk_text(f"{p1}\n\n{p2}\n\n{p3}", chunk_size=75, chunk_overlap=60)
    assert len(chunks) >= 2
    # Every word from original text appears intact (no mid-word splits)
    joined = " ".join(chunks)
    for word in ["First", "paragraph", "Second", "continues", "Third", "cleanly."]:
        assert word in joined


def test_chunk_text_oversized_sentence_no_mid_word_split():
    text = " ".join(f"word{i}" for i in range(40))
    chunks = chunk_text(text, chunk_size=50, chunk_overlap=15)
    assert len(chunks) > 1
    for ch in chunks:
        assert len(ch) <= 50
        for token in ch.split():
            assert token.startswith("word")


def test_validate_file_checks_extension_size_and_magic():
    with pytest.raises(IngestionError, match="Unsupported"):
        validate_file("script.exe", b"abc", 20)
    with pytest.raises(IngestionError, match="empty"):
        validate_file("empty.txt", b"", 20)
    with pytest.raises(IngestionError, match="size limit"):
        validate_file("big.txt", b"a" * (2 * 1024 * 1024), 1)
    with pytest.raises(IngestionError, match="valid PDF"):
        validate_file("fake.pdf", b"not a pdf", 20)
    with pytest.raises(IngestionError, match="binary"):
        validate_file("bin.md", b"hello\x00world", 20)


def test_extract_pages_txt_and_docx():
    pages = extract_pages(".md", b"# Title\n\nHello world.", "notes.md")
    assert pages == [(1, "# Title\n\nHello world.")]

    buf = io.BytesIO()
    d = docx.Document()
    d.add_paragraph("Policy overview")
    d.save(buf)
    docx_pages = extract_pages(".docx", buf.getvalue(), "policy.docx")
    assert docx_pages == [(1, "Policy overview")]


def test_sanitize_filename():
    assert sanitize_filename("../../etc/passwd") == "passwd"
    assert sanitize_filename("my report (v2).pdf") == "my report (v2).pdf"
