import { TOOLS as tools } from "./catalog";
import { rank, toolText } from "./rank";
import type { SearchResponse } from "./types";

// Same model as the backend (sentence-transformers all-MiniLM-L6-v2), as ONNX for the browser.
// Keep tool text in sync with backend/app/search.py.
const MODEL = "Xenova/all-MiniLM-L6-v2";

type Embed = (texts: string[]) => Promise<number[][]>;
let loading: Promise<{ embed: Embed; toolVectors: number[][] }> | null = null;

async function load() {
    // loaded on demand so the API build never downloads the model code
    const { pipeline } = await import("@huggingface/transformers");
    const extractor = await pipeline("feature-extraction", MODEL, { dtype: "q8" });
    const embed: Embed = async (texts) =>
        (await extractor(texts, { pooling: "mean", normalize: true })).tolist() as number[][];
    return { embed, toolVectors: await embed(tools.map(toolText)) };
}

/** Starts downloading the model (about 23 MB, cached by the browser after the first visit). */
export function loadDemoModel() {
    if (!loading) {
        loading = load();
        loading.catch(() => {
            loading = null; // allow a retry after a network error
        });
    }
    return loading;
}

export async function searchDemo(text: string): Promise<SearchResponse> {
    const query = text.trim();
    if (!query) return { results: [], scores: {} };
    const { embed, toolVectors } = await loadDemoModel();
    const [queryVector] = await embed([query]);
    return rank(query, queryVector, toolVectors, tools);
}
