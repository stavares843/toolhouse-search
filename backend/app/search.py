import json
import re
from pathlib import Path

import faiss
import numpy as np

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
DATA_PATH = DATA_DIR / "tools.json"
MODEL_NAME = "all-MiniLM-L6-v2"
# minimum cosine similarity for a semantic match, shared with the frontend
THRESHOLD = json.loads((DATA_DIR / "config.json").read_text(encoding="utf-8"))["threshold"]
MIN_WORD_LENGTH = 3
STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "into", "are", "was",
    "you", "your", "our", "can", "use", "using", "tool", "tools", "who", "what",
    "how", "which", "about", "need", "want", "find", "some", "any", "all",
}


def load_tools(path=DATA_PATH):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def tool_text(tool):
    """Text that gets embedded for a tool. Keep in sync with frontend/src/search/demo.ts."""
    return f"{tool['name']}: {tool['description']}"


def tokenize(text):
    return re.findall(r"[a-z0-9]+", text.lower())


def keywords(text):
    return {w for w in tokenize(text) if len(w) >= MIN_WORD_LENGTH and w not in STOPWORDS}


def keyword_matches(query, tools):
    """Whole-word fallback: tools sharing at least one meaningful word with the query."""
    wanted = keywords(query)
    if not wanted:
        return []
    return [t for t in tools if wanted & set(tokenize(f"{t['name']} {t['description']}"))]


class ToolIndex:
    def __init__(self, model, tools):
        self.model = model
        self.tools = tools
        embeddings = self._encode([tool_text(t) for t in tools])
        self.index = faiss.IndexFlatIP(embeddings.shape[1])
        self.index.add(embeddings)

    def _encode(self, texts):
        vectors = self.model.encode(texts, normalize_embeddings=True)
        return np.asarray(vectors, dtype="float32")

    def search(self, query, threshold=THRESHOLD):
        """Matching tools, best first, each with its cosine `score`."""
        return self.search_with_scores(query, threshold)[0]

    def search_with_scores(self, query, threshold=THRESHOLD):
        """Returns (matches, scores): scores maps every tool id to its cosine similarity."""
        query = query.strip()
        if not query:
            return [], {}

        # one encode per query; inner product of normalized vectors is cosine similarity
        sims, indices = self.index.search(self._encode([query]), len(self.tools))
        scores = {
            self.tools[idx]["id"]: float(sim)
            for sim, idx in zip(sims[0], indices[0])
            if 0 <= idx < len(self.tools)
        }
        ranked = sorted(
            (t for t in self.tools if t["id"] in scores), key=lambda t: scores[t["id"]], reverse=True
        )
        results = [t for t in ranked if scores[t["id"]] >= threshold]
        if not results:
            results = keyword_matches(query, self.tools)
        return [{**t, "score": scores.get(t["id"], 0.0)} for t in results], scores


def build_index():
    from sentence_transformers import SentenceTransformer

    return ToolIndex(SentenceTransformer(MODEL_NAME), load_tools())
