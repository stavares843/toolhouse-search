import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import app, get_index
from app.search import ToolIndex, keywords, load_tools

DIMS = 1024


class FakeModel:
    """Bag-of-words stand-in for SentenceTransformer, so tests run without downloading a model.

    Each distinct keyword gets its own dimension, so the cosine score is plain word overlap.
    """

    def __init__(self):
        self.calls = []
        self.vocab = {}

    def encode(self, texts, normalize_embeddings=False):
        self.calls.append(list(texts))
        vectors = np.zeros((len(texts), DIMS + 1), dtype="float32")
        for row, text in enumerate(texts):
            for word in keywords(text):
                vectors[row, self.vocab.setdefault(word, len(self.vocab))] = 1.0
            if not vectors[row].any():
                vectors[row, -1] = 1.0  # text with no keywords points somewhere else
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
