# Toolhouse Search

Semantic search over a small catalog of tools. Type what you need ("summarize an article") and get the tools that fit, even when they share no words with your query.

**Live demo:** https://stavares843.github.io/toolhouse-search/ (runs fully in your browser)

https://github.com/user-attachments/assets/dcf2747e-16ef-49d0-b290-523a56a7c204

(The recording shows the previous UI. The current one places your query on a map of the catalog, described below.)

## How it works

- Each tool in `data/tools.json` is embedded as `"name: description"` with `all-MiniLM-L6-v2`.
- The query is embedded once and compared by cosine similarity (FAISS `IndexFlatIP` on normalized vectors). Tools scoring 0.5 or more are returned, best first.
- If nothing clears the threshold, a whole-word keyword match is used as a fallback. Stopwords and words under 3 letters are ignored, so "to" or "the tool" return nothing instead of everything.

The UI shows the result on a map: your query is the dot in the center, and each tool sits at a fixed angle at a distance proportional to `1 - score`, so closer tools are more similar. The dashed circle is the 0.50 threshold. Tools found only by the keyword fallback are drawn just inside it and listed as "word match".

There are two ways to run search:

| Mode | When | Where search runs |
| --- | --- | --- |
| API | `VITE_API_URL` is set at build time | FastAPI backend with FAISS + sentence-transformers |
| Demo | `VITE_API_URL` is not set (the GitHub Pages build) | In the browser with transformers.js (quantized model, about 23 MB, downloaded on first search) |

Both use the same tool text, threshold and fallback rules.

## Tech stack

- **Backend:** FastAPI, FAISS, sentence-transformers
- **Frontend:** React + TypeScript, Vite, transformers.js for the demo

## Run locally

Requires Python 3.12+ (numpy 2.5 needs it) and Node 20.19+.

### Backend

```
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

The model downloads on first start (about 90 MB). On Linux without a GPU, add `--extra-index-url https://download.pytorch.org/whl/cpu` to the install to get the much smaller CPU build of torch.

Settings (environment variables):

- `ALLOWED_ORIGINS`: comma-separated origins allowed by CORS. Default `http://localhost:5173`.

### Frontend

In another terminal:

```
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. `npm run dev` talks to the API at `http://127.0.0.1:8000` (set in `frontend/.env.development`).

To try the in-browser demo instead, run `npm run build && npm run preview`.

## API

`POST /search` with `{"text": "..."}` (1 to 200 characters):

```
curl -X POST "http://127.0.0.1:8000/search" -H "Content-Type: application/json" -d '{"text": "machine learning"}'
```

```
{
  "results": [{"id": 2, "name": "ML Predictor", "description": "A tool for making machine learning predictions.", "score": 0.71}],
  "scores": {"1": 0.31, "2": 0.71, "3": 0.29, "4": 0.18, "5": 0.12}
}
```

`results` are the matches, best first, each with its cosine `score`. `scores` maps every tool id to its cosine similarity, matches or not. (The numbers above are illustrative.)

## Tests

```
cd backend
pip install -r requirements-dev.txt
pytest
```

The tests use a small stub model, so they run in well under a second. `RUN_MODEL_TESTS=1 pytest` also runs a check against the real model.

## Adding tools

Edit `data/tools.json`. The backend and the demo both read it.

## CI and deployment

`.github/workflows/ci.yml` runs on every push and pull request:

- backend tests, including the real-model test
- a frontend build

On pushes to `main` it then deploys the demo to GitHub Pages. To turn this on, set **Settings > Pages > Source** to **GitHub Actions**.

## License

[MIT](LICENSE)
