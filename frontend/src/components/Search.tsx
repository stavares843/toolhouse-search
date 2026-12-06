import { type CSSProperties, useEffect, useRef, useState } from "react";
import { searchApi } from "../search/api";
import { CATEGORIES, TOOLS, topIds } from "../search/catalog";
import { type DownloadProgress, loadDemoModel, onDemoProgress, searchDemo } from "../search/demo";
import { THRESHOLD, THRESHOLD_TEXT } from "../search/rank";
import type { Hit, SearchResponse } from "../search/types";
import ToolMap, { categoryColor, type MapState } from "./ToolMap";

// With no API URL (e.g. the GitHub Pages build) search runs in the browser.
const API_URL = import.meta.env.VITE_API_URL;
const runSearch = (text: string): Promise<SearchResponse> =>
    API_URL ? searchApi(API_URL, text) : searchDemo(text);

const MAX_LENGTH = 200; // same limit as the API
const EXAMPLES = ["summarize an article", "remove the background from a photo", "why does my app crash", "turn a podcast into text"];
const CLOSEST = 5; // always shown, even when nothing reaches the threshold

type Done = { kind: "done"; query: string } & SearchResponse;
type Status =
    | { kind: "idle" }
    | { kind: "loading"; message: string }
    | Done
    | { kind: "error"; message: string };

const mb = (bytes: number) => (bytes / 1e6).toFixed(1);
const formatScore = (hit: Hit) => (hit.score >= THRESHOLD ? hit.score.toFixed(2) : "word match");

const byId = new Map(TOOLS.map((tool) => [tool.id, tool]));

function mapLabel(last: Done | null): string {
    const total = `${TOOLS.length} tools in ${CATEGORIES.length} categories (${CATEGORIES.join(", ")})`;
    if (!last) return `Map of ${total}. Search to place your query in the center; closer tools are more similar.`;
    const matches = last.results.length
        ? `Matches: ${last.results.map((hit) => `${hit.name} (${formatScore(hit)})`).join(", ")}.`
        : `None are inside the ${THRESHOLD_TEXT} match line.`;
    const closest = topIds(last.scores, CLOSEST)
        .map((id) => `${byId.get(id)?.name} ${last.scores[id].toFixed(2)}`)
        .join(", ");
    return `Map of ${total} around "${last.query}". ${matches} Closest: ${closest}.`;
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
    const matchIds = new Set(last?.results.map((hit) => hit.id));
    const closeIds = new Set(last ? topIds(last.scores, CLOSEST).filter((id) => !matchIds.has(id)) : []);
    const mapState: MapState = last && { scores: last.scores, matchIds, closeIds };
    // hovering or focusing a tool (in the list or on the map) wins over the clicked one
    const [hoverId, setHoverId] = useState<number | null>(null);
    const [pinnedId, setPinnedId] = useState<number | null>(null);
    const activeId = hoverId ?? pinnedId;
    const [closed, setClosed] = useState<Set<string>>(() => new Set());
    const toggleGroup = (category: string) =>
        setClosed((current) => {
            const next = new Set(current);
            if (!next.delete(category)) next.add(category);
            return next;
        });
    const togglePin = (id: number) => setPinnedId((current) => (current === id ? null : id));
    // picking a dot on the map opens its group in the list
    const pickOnMap = (id: number) => {
        const category = byId.get(id)?.category;
        if (category) setClosed((current) => (current.has(category) ? new Set([...current].filter((c) => c !== category)) : current));
        togglePin(id);
    };

    // after a search, tools are sorted by score inside each group and groups by their best tool
    const scoreOf = (id: number) => last?.scores[id] ?? 0;
    const groups = CATEGORIES.map((category) => {
        const members = TOOLS.filter((tool) => tool.category === category);
        if (last) members.sort((a, b) => scoreOf(b.id) - scoreOf(a.id));
        return { category, members, matches: members.filter((tool) => matchIds.has(tool.id)).length };
    });
    if (last) groups.sort((a, b) => scoreOf(b.members[0].id) - scoreOf(a.members[0].id));

    return (
        <div className="app">
            <main className="panel">
                <header className="intro">
                    <h1 className="title">Find the right tool</h1>
                    <p className="subtitle">Your words land on a map of the catalog. The closest tools are the matches.</p>
                </header>

                <section className="how" aria-labelledby="how-title">
                    <h2 id="how-title" className="section-title">How it works</h2>
                    <ol>
                        <li>The catalog has {TOOLS.length} tools in {CATEGORIES.length} categories, each with a short description.</li>
                        <li>
                            A small AI model {API_URL ? "on the server" : "running in your browser"} turns your words and
                            each description into numbers that capture what they are about.
                        </li>
                        <li>
                            Tools whose description is close to your words land near your query. Inside the dashed
                            circle (score {THRESHOLD_TEXT} or more) they count as a match. The {CLOSEST} closest tools are
                            always marked, even when none of them reach it.
                        </li>
                    </ol>
                </section>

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

                <div className="feedback">
                    <p className={`status${status.kind === "error" ? " error" : ""}`} role="status" aria-live="polite">
                        {status.kind === "loading" && status.message}
                        {status.kind === "error" && status.message}
                        {status.kind === "done" && status.results.length === 0 &&
                            `No tools reach ${THRESHOLD_TEXT} for "${status.query}". The ${CLOSEST} closest are marked on the map.`}
                        {status.kind === "done" && status.results.length > 0 &&
                            `${status.results.length} ${status.results.length === 1 ? "match" : "matches"} for "${status.query}"`}
                    </p>
                    {loading && download && download.loaded < download.total && (
                        <p className="progress" aria-hidden="true">
                            Downloaded {mb(download.loaded)} of {mb(download.total)} MB
                        </p>
                    )}
                </div>

                <section className="catalog" aria-labelledby="catalog-title">
                    <h2 id="catalog-title" className="section-title">
                        The catalog <span className="count">{TOOLS.length} tools in {CATEGORIES.length} categories</span>
                    </h2>
                    <div className="groups">
                        {groups.map(({ category, members, matches }) => {
                            const open = !closed.has(category);
                            const listId = `group-${category.toLowerCase().replace(/\W+/g, "-")}`;
                            return (
                                <div key={category} className="group" style={{ "--cat": categoryColor(category) } as CSSProperties}>
                                    <h3 className="group-title">
                                        <button
                                            type="button"
                                            aria-expanded={open}
                                            aria-controls={listId}
                                            onClick={() => toggleGroup(category)}
                                        >
                                            <span className="chevron" aria-hidden="true" />
                                            <span className="group-name">{category}</span>
                                            <span className="group-count">
                                                {last && matches > 0
                                                    ? `${matches} ${matches === 1 ? "match" : "matches"}`
                                                    : `${members.length} tools`}
                                            </span>
                                        </button>
                                    </h3>
                                    <ul id={listId} hidden={!open}>
                                        {members.map((tool) => {
                                            const score = last?.scores[tool.id];
                                            const isMatch = matchIds.has(tool.id);
                                            const isClose = closeIds.has(tool.id);
                                            const classes = [
                                                "tool-item",
                                                isMatch && "is-match",
                                                isClose && "is-close",
                                                activeId === tool.id && "is-active",
                                            ];
                                            return (
                                                <li key={tool.id}>
                                                    <button
                                                        type="button"
                                                        className={classes.filter(Boolean).join(" ")}
                                                        aria-pressed={pinnedId === tool.id}
                                                        onClick={() => togglePin(tool.id)}
                                                        onMouseEnter={() => setHoverId(tool.id)}
                                                        onMouseLeave={() => setHoverId(null)}
                                                        onFocus={() => setHoverId(tool.id)}
                                                        onBlur={() => setHoverId(null)}
                                                    >
                                                        <span className="tool-head">
                                                            <span className="tool-name">{tool.name}</span>
                                                            {score !== undefined && (
                                                                <span className="tool-score">
                                                                    {isMatch && (
                                                                        <span className="tag">
                                                                            {score >= THRESHOLD ? "match" : "word match"}
                                                                        </span>
                                                                    )}
                                                                    {isClose && <span className="tag tag-close">close</span>}
                                                                    {score.toFixed(2)}
                                                                </span>
                                                            )}
                                                        </span>
                                                        <span className="tool-desc">{tool.description}</span>
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            );
                        })}
                    </div>
                    {last && last.results.some((hit) => hit.score < THRESHOLD) && (
                        <p className="note">No tool reached {THRESHOLD_TEXT}, so tools sharing a word with your query are shown.</p>
                    )}
                </section>

                <p className="mode">
                    {API_URL
                        ? "Results come from the FastAPI backend (FAISS + all-MiniLM-L6-v2)."
                        : "Demo mode: search runs in your browser with all-MiniLM-L6-v2. No data leaves the page."}
                </p>
            </main>

            <section className="map" aria-label="Similarity map">
                <ToolMap
                    tools={TOOLS}
                    state={mapState}
                    label={mapLabel(last)}
                    loading={loading}
                    activeId={activeId}
                    onHover={setHoverId}
                    onPick={pickOnMap}
                />
                <ul className="legend" aria-hidden="true">
                    <li><span className="swatch swatch-match" />match</li>
                    <li><span className="swatch swatch-close" />closest</li>
                    <li><span className="swatch swatch-far" />other tools</li>
                    <li><span className="swatch swatch-line" />{THRESHOLD_TEXT} match line</li>
                </ul>
            </section>
        </div>
    );
}
