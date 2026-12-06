import toolsData from "../../../data/tools.json";
import type { Tool } from "./types";

/** The shared catalog (data/tools.json), also read by the backend. */
export const TOOLS: Tool[] = toolsData;

/** Categories in the order they first appear in the catalog. */
export const CATEGORIES: string[] = [...new Set(TOOLS.map((tool) => tool.category))];

/** Ids of the `count` best scoring tools, best first. */
export function topIds(scores: Record<string, number>, count: number): number[] {
    return TOOLS.map((tool) => tool.id)
        .filter((id) => scores[id] !== undefined)
        .sort((a, b) => scores[b] - scores[a])
        .slice(0, count);
}
