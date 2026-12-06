import { useRef, useState } from "react";
import { searchApi } from "../search/api";
import { loadDemoModel, searchDemo } from "../search/demo";
import type { Tool } from "../search/types";

// With no API URL (e.g. the GitHub Pages build) search runs in the browser.
const API_URL = import.meta.env.VITE_API_URL;
const runSearch = (text: string) => (API_URL ? searchApi(API_URL, text) : searchDemo(text));

const MAX_LENGTH = 200; // same limit as the API
const EXAMPLES = ["machine learning", "summarize an article", "virtual helper"];

type Status =
    | { kind: "idle" }
    | { kind: "loading"; message: string }
    | { kind: "done"; query: string; results: Tool[] }
    | { kind: "error"; message: string };

export default function Search() {
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState<Status>({ kind: "idle" });
    const latest = useRef(0);

    const search = async (text: string) => {
        const q = text.trim();
        if (!q) return;
        const id = ++latest.current; // ignore answers to older searches
        setStatus({
            kind: "loading",
            message: API_URL ? "Searching..." : "Loading the model on first search, then searching...",
        });
        try {
            if (!API_URL) await loadDemoModel();
            if (id === latest.current) setStatus({ kind: "loading", message: "Searching..." });
            const results = await runSearch(q);
            if (id === latest.current) setStatus({ kind: "done", query: q, results });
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
        }
    };

    const loading = status.kind === "loading";

    return (
        <main className="page">
            <h1 className="title">Toolhouse Search</h1>
            <p className="subtitle">Describe what you need and find the right tool.</p>

            <form
                className="search-box"
                role="search"
                onSubmit={(e) => {
                    e.preventDefault();
                    search(query);
                }}
            >
                <label htmlFor="query" className="visually-hidden">Search for tools</label>
                <input
                    id="query"
                    type="search"
                    placeholder="Search for tools..."
                    value={query}
                    maxLength={MAX_LENGTH}
                    autoComplete="off"
                    onChange={(e) => onChange(e.target.value)}
                    onFocus={() => {
                        if (!API_URL) loadDemoModel().catch(() => {}); // start the download early
                    }}
                />
                <button type="submit" disabled={loading || !query.trim()}>
                    {loading ? "Searching" : "Search"}
                </button>
            </form>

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

            <p className={`status${status.kind === "error" ? " error" : ""}`} role="status" aria-live="polite">
                {status.kind === "loading" && status.message}
                {status.kind === "error" && status.message}
                {status.kind === "done" && status.results.length === 0 && `No tools match "${status.query}".`}
                {status.kind === "done" && status.results.length > 0 &&
                    `${status.results.length} ${status.results.length === 1 ? "tool" : "tools"} found`}
            </p>

            {status.kind === "done" && (
                <ul className="results">
                    {status.results.map((tool) => (
                        <li key={tool.id} className="result">
                            <h2>{tool.name}</h2>
                            <p>{tool.description}</p>
                        </li>
                    ))}
                </ul>
            )}

            <p className="mode">
                {API_URL
                    ? "Results come from the FastAPI backend (FAISS + all-MiniLM-L6-v2)."
                    : "Demo mode: search runs in your browser with all-MiniLM-L6-v2. No data leaves the page."}
            </p>
        </main>
    );
}
