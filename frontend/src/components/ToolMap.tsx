import { THRESHOLD } from "../search/rank";
import type { Tool } from "../search/types";

// The map is drawn in a square viewBox centered on the query.
const HALF = 320;
// Radius of the 0.50 match line. Distance is (1 - score) scaled so that score 0.50 lands exactly here.
const R_MATCH = 120;
const PER_UNIT = R_MATCH / (1 - THRESHOLD);
const R_MIN = 16; // keeps near-perfect matches off the query dot
const R_MAX = HALF - 36; // very low (negative) scores are pinned to the edge
const R_IDLE = R_MATCH + 36; // before any search
const LABEL_GAP = 12;
const CHAR_WIDTH = 7.6; // rough width of a 13px Inter character, enough to keep labels inside the map

export type MapState = {
    scores: Record<string, number>;
    matchIds: Set<number>;
} | null;

type Props = {
    tools: Tool[];
    state: MapState;
    label: string;
    loading?: boolean;
};

function radiusFor(score: number | undefined, isMatch: boolean): number {
    if (score === undefined) return R_IDLE;
    const r = (1 - score) * PER_UNIT;
    // matches from the whole-word fallback sit just inside the line even when their score is lower
    if (isMatch && r > R_MATCH) return R_MATCH - 10;
    return Math.min(R_MAX, Math.max(R_MIN, r));
}

export default function ToolMap({ tools, state, label, loading = false }: Props) {
    // fixed, evenly spaced angle per tool, ordered by id so it never moves between searches
    const ordered = [...tools].sort((a, b) => a.id - b.id);

    return (
        <svg className="map-svg" viewBox={`${-HALF} ${-HALF} ${HALF * 2} ${HALF * 2}`} role="img" aria-label={label}>
            <circle className="match-line" r={R_MATCH} />

            {ordered.map((tool, i) => {
                const angle = -Math.PI / 2 + (i * 2 * Math.PI) / ordered.length;
                const isMatch = state?.matchIds.has(tool.id) ?? false;
                const r = radiusFor(state?.scores[tool.id], isMatch);
                const x = r * Math.cos(angle);
                const y = r * Math.sin(angle);

                // label goes on the outer side, and flips inward when it would run off the edge
                const width = tool.name.length * CHAR_WIDTH;
                const outward = x >= 0 ? 1 : -1;
                const fits = Math.abs(x) + LABEL_GAP + width <= HALF - 8;
                const side = fits ? outward : -outward;

                return (
                    <g key={tool.id} className={`tool${isMatch ? " is-match" : ""}${state ? "" : " is-idle"}`}>
                        <line
                            className="ray"
                            x2={1}
                            vectorEffect="non-scaling-stroke"
                            style={{ transform: `rotate(${angle}rad) scaleX(${isMatch ? r : 0})` }}
                        />
                        <g className="dot" style={{ transform: `translate(${x}px, ${y}px)` }}>
                            <circle r={7} />
                            <text
                                x={side * LABEL_GAP}
                                dominantBaseline="central"
                                textAnchor={side > 0 ? "start" : "end"}
                            >
                                {tool.name}
                            </text>
                        </g>
                    </g>
                );
            })}

            <g className={`query${state ? "" : " is-idle"}${loading ? " is-loading" : ""}`}>
                <circle className="pulse" r={9} />
                <circle r={9} />
                <text y={28} textAnchor="middle">your query</text>
            </g>
        </svg>
    );
}
