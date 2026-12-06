# CLAUDE.md

Semantic search over a catalog of developer and AI tools. FastAPI + FAISS + sentence-transformers backend in `backend/`, React + Vite frontend in `frontend/`. Without `VITE_API_URL` the frontend runs search in the browser with transformers.js (the GitHub Pages demo).

## Run the tests

CI (`.github/workflows/ci.yml`) runs on pushes to main, pull requests and manual dispatch.

Backend, Python 3.14:

```
cd backend
pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements-dev.txt
RUN_MODEL_TESTS=1 pytest -v
```

Without `RUN_MODEL_TESTS=1` only the stub-model tests run.

Frontend, Node 26:

```
cd frontend
npm ci
npm run build
```

## Deploy

On push to main, after both jobs pass, the `deploy` job publishes `frontend/dist` to GitHub Pages: https://stavares843.github.io/toolhouse-search/. CI builds with `VITE_BASE=/<repo name>/` and no `VITE_API_URL`.

## Rules

- The match threshold lives only in `data/config.json`. Backend and frontend both read it.
- Tools live in `data/tools.json`, each with a unique `id`, `name`, one-sentence `description` and `category`. Backend and demo both read it.
- API mode and demo mode must use the same tool text, threshold and keyword fallback rules.
