import { useSyncExternalStore } from "react";
import { THRESHOLD, THRESHOLD_TEXT } from "../search/rank";
import type { Tool } from "../search/types";

// The map is drawn in a square viewBox centered on the query.
const HALF = 340;
// Radius of the match line. Distance is (1 - score) scaled so that a score equal to THRESHOLD lands exactly here.
const R_MATCH = 120;
const PER_UNIT = R_MATCH / (1 - THRESHOLD);
const R_MIN = 16; // keeps near-perfect matches off the query dot
const R_MAX = 2 * R_MATCH + 44; // very low (negative) scores are pinned here
const R_IDLE = R_MATCH + 36; // before any search
const LABEL_GAP = 18;
const EDGE = 16; // labels stay at least this far from the edge of the map
const CHAR_RATIO = 0.56; // rough width of an Inter character per unit of font size

// On small screens the whole map is scaled down, so the text is drawn larger to stay readable.
const SMALL = "(max-width: 600px)";
const subscribe = (onChange: () => void) => {
    const query = window.matchMedia(SMALL);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
};
const isSmall = () => window.matchMedia(SMALL).matches;

export type MapState = {
    scores: Record<string, number>;
    matchIds: Set<number>;
} | null;

type Props = {
    tools: Tool[];
    state: MapState;
    label: string;
    loading?: boolean;
    activeId?: number | null;
    onHover?: (id: number | null) => void;
    onPick?: (id: number) => void;
};

function radiusFor(score: number | undefined, isMatch: boolean): number {
    if (score === undefined) return R_IDLE;
    const r = (1 - score) * PER_UNIT;
    // matches from the whole-word fallback sit just inside the line even when their score is lower
    if (isMatch && r > R_MATCH) return R_MATCH - 10;
    return Math.min(R_MAX, Math.max(R_MIN, r));
}

export default function ToolMap({ tools, state, label, loading = false, activeId = null, onHover, onPick }: Props) {
    const small = useSyncExternalStore(subscribe, isSmall, () => false);
    const fontSize = small ? 22 : 15;
    const noteSize = small ? 21 : 13;
    // fixed, evenly spaced angle per tool, ordered by id so it never moves between searches
    const ordered = [...tools].sort((a, b) => a.id - b.id);

    return (
        <svg className="map-svg" viewBox={`${-HALF} ${-HALF} ${HALF * 2} ${HALF * 2}`} role="img" aria-label={label}>
            <circle className="match-line" r={R_MATCH} />
            <g className="note" fontSize={noteSize} textAnchor="middle">
                <text className="match-note" y={R_MATCH + noteSize + 6}>match line {THRESHOLD_TEXT}</text>
                <text y={R_MATCH + 2 * noteSize + 14}>closer = more similar</text>
            </g>

            {!state && !loading && (
                <g className="hint" fontSize={fontSize} textAnchor="middle">
                    <text y={-3.4 * fontSize}>Type what you need,</text>
                    <text y={-2.2 * fontSize}>or try an example.</text>
                    <text y={-1 * fontSize}>Your query will appear here.</text>
                </g>
            )}

            {ordered.map((tool, i) => {
                const angle = -Math.PI / 2 + (i * 2 * Math.PI) / ordered.length;
                const score = state?.scores[tool.id];
                const isMatch = state?.matchIds.has(tool.id) ?? false;
                const r = radiusFor(score, isMatch);
                const x = r * Math.cos(angle);
                const y = r * Math.sin(angle);
                const scoreText = score === undefined ? "" : score.toFixed(2);

                // label goes on the outer side, or under the dot when it would run off the edge
                const chars = tool.name.length + (scoreText ? scoreText.length + 1 : 0);
                const width = chars * fontSize * CHAR_RATIO;
                const outward = x >= 0 ? 1 : -1;
                const fits = Math.abs(x) + LABEL_GAP + width <= HALF - EDGE;
                const gap = LABEL_GAP + (small ? 6 : 0);
                const labelPos = fits
                    ? { x: outward * gap, y: 0, anchor: outward > 0 ? ("start" as const) : ("end" as const) }
                    : { x: 0, y: (y >= 0 ? 1 : -1) * (gap + fontSize * 0.6), anchor: "middle" as const };

                const classes = ["tool", isMatch && "is-match", !state && "is-idle", activeId === tool.id && "is-active"];
                return (
                    <g
                        key={tool.id}
                        className={classes.filter(Boolean).join(" ")}
                        onMouseEnter={() => onHover?.(tool.id)}
                        onMouseLeave={() => onHover?.(null)}
                        onClick={() => onPick?.(tool.id)}
                    >
                        <line
                            className="ray"
                            x2={1}
                            vectorEffect="non-scaling-stroke"
                            style={{ transform: `rotate(${angle}rad) scaleX(${isMatch ? r : 0})` }}
                        />
                        <g className="dot" style={{ transform: `translate(${x}px, ${y}px)` }}>
                            <circle className="ring" r={small ? 18 : 13} />
                            <circle r={small ? 10 : 7} />
                            <text
                                x={labelPos.x}
                                y={labelPos.y}
                                fontSize={fontSize}
                                dominantBaseline="central"
                                textAnchor={labelPos.anchor}
                            >
                                {tool.name}
                                {scoreText && <tspan className="label-score" dx={fontSize * 0.4}>{scoreText}</tspan>}
                            </text>
                        </g>
                    </g>
                );
            })}

            <g className={`query${state ? "" : " is-idle"}${loading ? " is-loading" : ""}`}>
                <circle className="pulse" r={9} />
                <circle r={small ? 12 : 9} />
                <text y={small ? 44 : 30} fontSize={small ? 20 : 14} textAnchor="middle">your query</text>
            </g>
        </svg>
    );
}
