"""Retriever untuk RAG: mencari potongan knowledge base yang relevan.

Dokumen markdown di knowledge_base/ dipecah per bagian (heading '## ') lalu
diindeks dengan TF-IDF. Ringan, tanpa layanan eksternal, dan mudah diganti ke
embedding/vector DB bila knowledge base membesar.
"""
from __future__ import annotations

import re
import threading
from dataclasses import dataclass

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.core import config
from app.genai import config as genai_config


@dataclass
class Chunk:
    id: str
    source: str
    doc_title: str
    section: str
    text: str


class KnowledgeBaseRetriever:
    def __init__(self):
        self._lock = threading.Lock()
        self.chunks: list[Chunk] = []
        self._vectorizer: TfidfVectorizer | None = None
        self._matrix = None

    def build(self) -> int:
        chunks: list[Chunk] = []
        for path in sorted(genai_config.KNOWLEDGE_BASE_DIR.glob("*.md")):
            text = path.read_text(encoding="utf-8")
            title_match = re.search(r"^# (.+)$", text, flags=re.MULTILINE)
            doc_title = title_match.group(1).strip() if title_match else path.stem
            for i, section in enumerate(re.split(r"^## ", text, flags=re.MULTILINE)[1:], start=1):
                heading, _, body = section.partition("\n")
                chunks.append(Chunk(id=f"{path.stem}#{i}", source=path.name, doc_title=doc_title,
                                    section=heading.strip(), text=body.strip()))
        vectorizer, matrix = None, None
        if chunks:
            vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)
            matrix = vectorizer.fit_transform([f"{c.doc_title} {c.section} {c.text}" for c in chunks])
        with self._lock:
            self.chunks, self._vectorizer, self._matrix = chunks, vectorizer, matrix
        return len(chunks)

    def search(self, query: str, top_k: int = genai_config.RAG_TOP_K) -> list[dict]:
        if self._matrix is None:
            self.build()
        if self._matrix is None:   # knowledge base kosong
            return []
        scores = cosine_similarity(self._vectorizer.transform([query]), self._matrix)[0]
        ranked = scores.argsort()[::-1][:top_k]
        return [
            {"id": self.chunks[i].id, "source": self.chunks[i].source, "title": self.chunks[i].doc_title,
             "section": self.chunks[i].section, "text": self.chunks[i].text, "score": round(float(scores[i]), 4)}
            for i in ranked if scores[i] > 0
        ]


retriever = KnowledgeBaseRetriever()
