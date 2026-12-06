# Toolhouse Search

Semantic search over a catalog of 36 developer and AI tools in 6 categories (text, data, code, images, audio, productivity). Type what you need ("summarize an article") and get the tools that fit, even when they share no words with your query.

**Live demo:** https://stavares843.github.io/toolhouse-search/ (runs fully in your browser)

![Toolhouse Search: the query "summarize an article" in the center of the map](docs/screenshot.png)

## How it works

- Each tool in `data/tools.json` is embedded as `"name: description"` with `all-MiniLM-L6-v2`.
- The query is embedded once and compared by cosine similarity (FAISS `IndexFlatIP` on normalized vectors). Tools scoring at least the threshold in `data/config.json` (0.40) are returned, best first. Both the backend and the frontend read it from there.
- If nothing clears the threshold, a whole-word keyword match is used as a fallback. Stopwords and words under 3 letters are ignored, so "to" or "the tool" return nothing instead of everything.

The UI shows the result on a map: your query is the dot in the center, each category has its own sector, and each tool sits at a fixed angle inside its sector at a distance proportional to `1 - score`, so closer tools are more similar. The dashed circle is the 0.40 threshold. Matches and the top 8 tools get labels; the others show theirs on hover. The 5 closest tools are always marked, even when none reach the threshold. Tools found only by the keyword fallback are drawn just inside the circle and listed as "word match".

Once the model is loaded, results update as you type (after 3 characters, 250 ms after the last keystroke), and the example chips run instantly. "Autoplay examples" cycles through them every 3 seconds until you type.

### Why 0.40

all-MiniLM-L6-v2 gives fairly low cosine scores to short queries against one-sentence descriptions. On 20 natural queries against this catalog, 0.50 left 8 with no match, for example "translate my website into spanish" (Language Translator 0.44) and "fix typos in my essay" (Grammar Checker 0.47). At 0.40, 16 of 20 get 1 to 3 matches, and the highest unrelated score was 0.37. Vague queries like "machine learning" stay below the line and show the closest tools instead.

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
curl -X POST "http://127.0.0.1:8000/search" -H "Content-Type: application/json" -d '{"text": "write unit tests"}'
```

```
{
  "results": [{"id": 14, "name": "Test Generator", "description": "Writes unit tests for existing functions and classes.", "category": "Code", "score": 0.70}],
  "scores": {"1": 0.12, "2": 0.15, "...": 0.0, "14": 0.70, "36": 0.11}
}
```

`results` are the matches, best first, each with its cosine `score`. `scores` maps every tool id to its cosine similarity, matches or not (shortened above). The numbers are illustrative.

## Tests

```
cd backend
pip install -r requirements-dev.txt
pytest
```

The tests use a small stub model, so they run in well under a second. `RUN_MODEL_TESTS=1 pytest` also runs a check against the real model.

## Adding tools

Edit `data/tools.json`: each tool needs a unique `id`, a `name`, a one-sentence `description` and a `category`. The backend and the demo both read it, and a new category gets its own sector on the map. The match threshold is in `data/config.json`.

## CI and deployment

`.github/workflows/ci.yml` runs on every push and pull request:

- backend tests, including the real-model test
- a frontend build

On pushes to `main` it then deploys the demo to GitHub Pages. To turn this on, set **Settings > Pages > Source** to **GitHub Actions**.

## License

[MIT](LICENSE)
