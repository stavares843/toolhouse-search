import type { SearchResponse } from "./types";

export async function searchApi(baseUrl: string, text: string): Promise<SearchResponse> {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error(`Search failed with status ${res.status}`);
    const data: Partial<SearchResponse> = await res.json();
    return { results: data.results ?? [], scores: data.scores ?? {} };
}
