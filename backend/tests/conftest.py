import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import app, get_index
from app.search import ToolIndex, load_tools, tokenize

VOCAB = ["data", "analysis", "machine", "learning", "predictions", "assistant", "ai",
         "graphs", "networks", "visualizing", "summarizes", "texts"]


class FakeModel:
    """Bag-of-words stand-in for SentenceTransformer, so tests run without downloading a model."""

    def __init__(self):
        self.calls = []

    def encode(self, texts, normalize_embeddings=False):
        self.calls.append(list(texts))
        vectors = np.zeros((len(texts), len(VOCAB) + 1), dtype="float32")
        for row, text in enumerate(texts):
            words = tokenize(text)
            for col, term in enumerate(VOCAB):
                vectors[row, col] = words.count(term)
            if not vectors[row].any():
                vectors[row, -1] = 1.0  # unrelated text points somewhere else
        if normalize_embeddings:
            vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
        return vectors


@pytest.fixture
def fake_model():
    return FakeModel()


@pytest.fixture
def index(fake_model):
    return ToolIndex(fake_model, load_tools())


@pytest.fixture
def client(index):
    app.dependency_overrides[get_index] = lambda: index
    yield TestClient(app)  # no context manager, so the real model is never loaded
    app.dependency_overrides.clear()
