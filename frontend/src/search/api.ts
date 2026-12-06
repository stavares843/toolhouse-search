import type { Tool } from "./types";

export async function searchApi(baseUrl: string, text: string): Promise<Tool[]> {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error(`Search failed with status ${res.status}`);
    const data: { results: Tool[] } = await res.json();
    return data.results;
}
