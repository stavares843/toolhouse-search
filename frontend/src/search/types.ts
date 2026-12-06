export type Tool = {
    id: number;
    name: string;
    description: string;
    category: string;
};

/** A matching tool with its cosine similarity to the query. */
export type Hit = Tool & { score: number };

/** Same shape from the API and the in-browser demo. */
export type SearchResponse = {
    results: Hit[];
    /** Cosine similarity of every tool, keyed by tool id. */
    scores: Record<string, number>;
};
