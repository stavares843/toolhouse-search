import config from "../../../data/config.json";
import type { SearchResponse, Tool } from "./types";

// Mirrors backend/app/search.py so the demo and the API return the same results.
/** Minimum cosine similarity for a semantic match (data/config.json, shared with the backend). */
export const THRESHOLD: number = config.threshold;
export const THRESHOLD_TEXT = THRESHOLD.toFixed(2);
const MIN_WORD_LENGTH = 3;
const STOPWORDS = new Set([
    "the", "and", "for", "with", "that", "this", "from", "into", "are", "was",
    "you", "your", "our", "can", "use", "using", "tool", "tools", "who", "what",
    "how", "which", "about", "need", "want", "find", "some", "any", "all",
]);

export function toolText(tool: Tool): string {
    return `${tool.name}: ${tool.description}`;
}

function tokenize(text: string): string[] {
    return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function keywords(text: string): Set<string> {
    return new Set(tokenize(text).filter((w) => w.length >= MIN_WORD_LENGTH && !STOPWORDS.has(w)));
}

/** Whole-word fallback: tools sharing at least one meaningful word with the query. */
export function keywordMatches(query: string, tools: Tool[]): Tool[] {
    const wanted = keywords(query);
    if (wanted.size === 0) return [];
    return tools.filter((t) => tokenize(`${t.name} ${t.description}`).some((w) => wanted.has(w)));
}

function dot(a: number[], b: number[]): number {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return sum;
}

/** Vectors must be normalized, so the dot product is the cosine similarity. */
export function rank(query: string, queryVector: number[], toolVectors: number[][], tools: Tool[]): SearchResponse {
    const scores: Record<string, number> = {};
    tools.forEach((tool, i) => {
        scores[tool.id] = dot(queryVector, toolVectors[i]);
    });
    const withScore = (tool: Tool) => ({ ...tool, score: scores[tool.id] });
    const hits = tools
        .filter((t) => scores[t.id] >= THRESHOLD)
        .sort((a, b) => scores[b.id] - scores[a.id]);
    const results = (hits.length > 0 ? hits : keywordMatches(query, tools)).map(withScore);
    return { results, scores };
}
