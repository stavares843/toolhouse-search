import os

import numpy as np
import pytest

from app.search import THRESHOLD, ToolIndex, keyword_matches, load_tools


def names(results):
    return [t["name"] for t in results]


def test_catalog_shape():
    tools = load_tools()
    assert len(tools) == len({t["id"] for t in tools})
    assert all({"id", "name", "description", "category"} <= set(t) for t in tools)
    assert len({t["category"] for t in tools}) == 6


def test_semantic_match(index):
    assert names(index.search("unit tests for functions")) == ["Test Generator"]


def test_query_is_encoded_once(index, fake_model):
    fake_model.calls.clear()
    index.search("charts from spreadsheets")
    assert fake_model.calls == [["charts from spreadsheets"]]


def test_short_and_stop_words_do_not_match_everything(index):
    for query in ["a", "to", "the tool", "for a"]:
        assert index.search(query) == [], query


def test_fallback_uses_whole_words():
    tools = load_tools()
    assert names(keyword_matches("summarizer", tools)) == ["Text Summarizer"]
    # "data" must not match "database" style substrings, and "ai" is too short to count
    assert keyword_matches("ai", tools) == []
    assert keyword_matches("dat", tools) == []


def test_blank_query(index):
    assert index.search("   ") == []


def test_missing_faiss_results_are_ignored(index):
    # FAISS pads with -1 when it has fewer than k hits; that must never map to tools[-1]
    index.index.search = lambda q, k: (np.array([[0.9, 0.9]]), np.array([[-1, 1]]))
    assert names(index.search("anything")) == ["Language Translator"]


def test_api_search(client):
    res = client.post("/search", json={"text": "charts from spreadsheets and tables"})
    assert res.status_code == 200
    assert names(res.json()["results"]) == ["Chart Builder"]


def test_results_carry_their_score(index):
    [hit] = index.search("unit tests for functions")
    assert hit["name"] == "Test Generator"
    # 3 shared keywords; the query has 3 and the tool text has 8
    assert hit["score"] == pytest.approx(3 / np.sqrt(3 * 8), abs=1e-5)


def test_api_returns_scores_for_every_tool(client):
    body = client.post("/search", json={"text": "charts from spreadsheets and tables"}).json()
    tools = load_tools()
    # every tool id gets a cosine score, so clients can show near misses too
    assert sorted(int(k) for k in body["scores"]) == sorted(t["id"] for t in tools)
    assert all(-1.0 <= s <= 1.0 + 1e-6 for s in body["scores"].values())
    [hit] = body["results"]
    assert hit["name"] == "Chart Builder"
    assert set(hit) == {"id", "name", "description", "category", "score"}
    key = str(hit["id"])
    assert hit["score"] == pytest.approx(body["scores"][key])
    assert hit["score"] >= THRESHOLD
    assert all(s < THRESHOLD for k, s in body["scores"].items() if k != key)


def test_fallback_results_keep_their_low_score(index):
    [hit] = index.search("summarizer")  # no semantic hit, found by the whole-word fallback
    assert hit["name"] == "Text Summarizer"
    assert hit["score"] < THRESHOLD


def test_api_rejects_long_query(client):
    assert client.post("/search", json={"text": "x" * 201}).status_code == 422


def test_api_rejects_empty_query(client):
    assert client.post("/search", json={"text": ""}).status_code == 422


def test_cors_allows_default_origin_only(client):
    ok = client.options("/search", headers={
        "Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "access-control-allow-credentials" not in ok.headers
    bad = client.options("/search", headers={
        "Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in bad.headers


@pytest.mark.skipif(not os.getenv("RUN_MODEL_TESTS"), reason="set RUN_MODEL_TESTS=1 to load the real model")
def test_real_model():
    from sentence_transformers import SentenceTransformer

    index = ToolIndex(SentenceTransformer("all-MiniLM-L6-v2"), load_tools())
    assert names(index.search("summarize an article"))[0] == "Text Summarizer"
    assert names(index.search("write unit tests"))[0] == "Test Generator"
    assert names(index.search("remove the background from a photo"))[0] == "Background Remover"
    assert index.search("to") == []


def test_threshold_comes_from_shared_config():
    import json
    from app.search import DATA_DIR

    assert THRESHOLD == json.loads((DATA_DIR / "config.json").read_text())["threshold"]
    assert 0 < THRESHOLD < 1
