import { useEffect, useRef, useState } from "react";
import { searchApi } from "../search/api";
import { TOOLS } from "../search/catalog";
import { type DownloadProgress, loadDemoModel, onDemoProgress, searchDemo } from "../search/demo";
import { THRESHOLD } from "../search/rank";
import type { Hit, SearchResponse } from "../search/types";
import ToolMap, { type MapState } from "./ToolMap";

// With no API URL (e.g. the GitHub Pages build) search runs in the browser.
const API_URL = import.meta.env.VITE_API_URL;
const runSearch = (text: string): Promise<SearchResponse> =>
    API_URL ? searchApi(API_URL, text) : searchDemo(text);

const MAX_LENGTH = 200; // same limit as the API
const EXAMPLES = ["machine learning", "summarize an article", "virtual helper"];

type Done = { kind: "done"; query: string } & SearchResponse;
type Status =
    | { kind: "idle" }
    | { kind: "loading"; message: string }
    | Done
    | { kind: "error"; message: string };

const mb = (bytes: number) => (bytes / 1e6).toFixed(1);
const formatScore = (hit: Hit) => (hit.score >= THRESHOLD ? hit.score.toFixed(2) : "word match");

function mapLabel(last: Done | null): string {
    const total = `${TOOLS.length} tools`;
    if (!last) return `Map of ${total}. Search to place your query in the center; closer tools are more similar.`;
    if (last.results.length === 0) {
        return `Map of ${total} around "${last.query}". None are inside the 0.50 match line.`;
    }
    const names = last.results.map((hit) => `${hit.name} (${formatScore(hit)})`).join(", ");
    return `Map of ${total} around "${last.query}". Inside the 0.50 match line: ${names}. The rest are too far.`;
}

export default function Search() {
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState<Status>({ kind: "idle" });
    // the map keeps the last answer while a new search runs, so the dots move from where they were
    const [last, setLast] = useState<Done | null>(null);
    const latest = useRef(0);
    const [download, setDownload] = useState<DownloadProgress | null>(null);

    useEffect(() => {
        if (API_URL) return;
        onDemoProgress(setDownload);
        return () => onDemoProgress(null);
    }, []);

    const search = async (text: string) => {
        const q = text.trim();
        if (!q) return;
        const id = ++latest.current; // ignore answers to older searches
        setStatus({
            kind: "loading",
            message: API_URL ? "Searching..." : "Loading the model (about 23 MB, first search only)...",
        });
        try {
            if (!API_URL) await loadDemoModel();
            if (id === latest.current) setStatus({ kind: "loading", message: "Searching..." });
            const response = await runSearch(q);
            if (id === latest.current) {
                const done: Done = { kind: "done", query: q, ...response };
                setStatus(done);
                setLast(done);
            }
        } catch (err) {
            console.error("Search failed:", err);
            if (id === latest.current) {
                setStatus({ kind: "error", message: "Something went wrong while searching. Please try again." });
            }
        }
    };

    const onChange = (value: string) => {
        setQuery(value);
        if (!value.trim()) {
            latest.current++;
            setStatus({ kind: "idle" });
            setLast(null);
        }
    };

    const loading = status.kind === "loading";
    const mapState: MapState = last && {
        scores: last.scores,
        matchIds: new Set(last.results.map((hit) => hit.id)),
    };

    return (
        <div className="app">
            <main className="panel">
                <h1 className="title">Find the right tool</h1>
                <p className="subtitle">Your words land on a map of the catalog. The closest tools are the matches.</p>

                <form
                    className="search-form"
                    role="search"
                    onSubmit={(e) => {
                        e.preventDefault();
                        search(query);
                    }}
                >
                    <label htmlFor="query" className="field-label">What do you need?</label>
                    <input
                        id="query"
                        type="search"
                        placeholder="e.g. summarize an article"
                        value={query}
                        maxLength={MAX_LENGTH}
                        autoComplete="off"
                        onChange={(e) => onChange(e.target.value)}
                        onFocus={() => {
                            if (!API_URL) loadDemoModel().catch(() => {}); // start the download early
                        }}
                    />
                    <button type="submit" className="primary" disabled={loading || !query.trim()}>
                        {loading ? "Placing..." : "Place on the map"}
                    </button>
                </form>

                <p className={`status${status.kind === "error" ? " error" : ""}`} role="status" aria-live="polite">
                    {status.kind === "loading" && status.message}
                    {status.kind === "error" && status.message}
                    {status.kind === "done" && status.results.length === 0 &&
                        `No tools match "${status.query}". The map still shows how close each one is.`}
                    {status.kind === "done" && status.results.length > 0 &&
                        `${status.results.length} ${status.results.length === 1 ? "match" : "matches"} for "${status.query}"`}
                </p>

                {loading && download && download.loaded < download.total && (
                    <p className="progress" aria-hidden="true">
                        Downloaded {mb(download.loaded)} of {mb(download.total)} MB
                    </p>
                )}

                {status.kind === "done" && status.results.length > 0 && (
                    <ul className="results">
                        {status.results.map((hit) => (
                            <li key={hit.id} className="result">
                                <div className="result-head">
                                    <h2>{hit.name}</h2>
                                    <span className="score">{formatScore(hit)}</span>
                                </div>
                                <p>{hit.description}</p>
                            </li>
                        ))}
                    </ul>
                )}

                <div className="examples">
                    <span>Try</span>
                    {EXAMPLES.map((example) => (
                        <button
                            key={example}
                            type="button"
                            onClick={() => {
                                setQuery(example);
                                search(example);
                            }}
                        >
                            {example}
                        </button>
                    ))}
                </div>

                <p className="mode">
                    {API_URL
                        ? "Results come from the FastAPI backend (FAISS + all-MiniLM-L6-v2)."
                        : "Demo mode: search runs in your browser with all-MiniLM-L6-v2. No data leaves the page."}
                </p>
            </main>

            <section className="map" aria-label="Similarity map">
                <ToolMap tools={TOOLS} state={mapState} label={mapLabel(last)} loading={loading} />
                <ul className="legend" aria-hidden="true">
                    <li><span className="swatch swatch-match" />match</li>
                    <li><span className="swatch swatch-far" />too far</li>
                    <li><span className="swatch swatch-line" />0.50 match line</li>
                </ul>
            </section>
        </div>
    );
}
