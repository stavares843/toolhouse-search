import { type CSSProperties, useEffect, useState, useSyncExternalStore } from "react";
import { CATEGORIES, topIds } from "../search/catalog";
import { THRESHOLD, THRESHOLD_TEXT } from "../search/rank";
import type { Tool } from "../search/types";

// The map is drawn in a square viewBox centered on the query.
const HALF = 340;
// Radius of the match line. Distance is (1 - score) scaled so that a score equal to THRESHOLD lands exactly here.
const R_MATCH = 120;
const PER_UNIT = R_MATCH / (1 - THRESHOLD);
const R_MIN = 16; // keeps near-perfect matches off the query dot
const R_MAX = HALF - 56; // very low (negative) scores are pinned here, inside the category labels
const R_SECTOR = HALF - 6;
const R_CATEGORY = HALF - 22;
// before any search the dots sit outside the match line, at staggered distances
const IDLE_RADII = [158, 214, 182, 238, 170, 200];
const LABELED = 8; // the best scoring tools get a label; the rest are dots with a tooltip
const LABELED_SMALL = 5; // fewer on phones, where the text is drawn larger
const LABEL_GAP = 16;
const EDGE = 12; // labels stay at least this far from the edge of the map
const CHAR_RATIO = 0.56; // rough width of an Inter character per unit of font size

/** Subtle sector colors, one per category, picked to sit apart from the amber accent and the match blue. */
const PALETTE = ["#9d8cff", "#4fd1c5", "#ff8fa8", "#b5e27a", "#d48bff", "#d9c3a0"];
export const categoryColor = (category: string) => PALETTE[CATEGORIES.indexOf(category) % PALETTE.length];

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
    /** The closest tools that are not matches. */
    closeIds: Set<number>;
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

const SPAN = (2 * Math.PI) / CATEGORIES.length;
// the first category is centered at the top, the rest follow clockwise
const sectorStart = (index: number) => -Math.PI / 2 - SPAN / 2 + index * SPAN;
const polar = (r: number, angle: number) => ({ x: r * Math.cos(angle), y: r * Math.sin(angle) });

/** Fixed angle and idle distance for every tool, so dots only ever move along their own ray. */
function layout(tools: Tool[]) {
    const place = new Map<number, { angle: number; idle: number; delay: number }>();
    CATEGORIES.forEach((category, c) => {
        const members = tools.filter((t) => t.category === category).sort((a, b) => a.id - b.id);
        members.forEach((tool, k) => {
            place.set(tool.id, {
                angle: sectorStart(c) + ((k + 0.5) / members.length) * SPAN,
                idle: IDLE_RADII[k % IDLE_RADII.length],
                delay: -((tool.id * 0.73) % 4), // spread the idle drift so dots do not move in step
            });
        });
    });
    return place;
}

function radiusFor(score: number | undefined, isMatch: boolean, idle: number): number {
    if (score === undefined) return idle;
    const r = (1 - score) * PER_UNIT;
    // matches from the whole-word fallback sit just inside the line even when their score is lower
    if (isMatch && r > R_MATCH) return R_MATCH - 10;
    return Math.min(R_MAX, Math.max(R_MIN, r));
}

function wedge(index: number): string {
    const a = polar(R_SECTOR, sectorStart(index));
    const b = polar(R_SECTOR, sectorStart(index) + SPAN);
    return `M0 0 L${a.x} ${a.y} A${R_SECTOR} ${R_SECTOR} 0 0 1 ${b.x} ${b.y} Z`;
}

/** True after the first paint, so the dots can fan out from the center on load. */
function useEntered() {
    const [entered, setEntered] = useState(false);
    useEffect(() => {
        let second = 0;
        const first = requestAnimationFrame(() => {
            second = requestAnimationFrame(() => setEntered(true));
        });
        return () => {
            cancelAnimationFrame(first);
            cancelAnimationFrame(second);
        };
    }, []);
    return entered;
}

export default function ToolMap({ tools, state, label, loading = false, activeId = null, onHover, onPick }: Props) {
    const small = useSyncExternalStore(subscribe, isSmall, () => false);
    const entered = useEntered();
    const [place] = useState(() => layout(tools));
    const fontSize = small ? 22 : 14;
    const noteSize = small ? 21 : 13;
    const categorySize = small ? 19 : 12;
    const labeled = new Set(state ? [...state.matchIds, ...topIds(state.scores, small ? LABELED_SMALL : LABELED)] : []);

    const labelFor = (name: string, scoreText: string, x: number, y: number) => {
        // the label goes on the outer side, or above/below the dot when it would run off the edge
        const chars = name.length + (scoreText ? scoreText.length + 1 : 0);
        const width = chars * fontSize * CHAR_RATIO;
        const outward = x >= 0 ? 1 : -1;
        const gap = LABEL_GAP + (small ? 6 : 0);
        if (Math.abs(x) + gap + width <= HALF - EDGE) {
            return { x: outward * gap, y: 0, anchor: outward > 0 ? ("start" as const) : ("end" as const) };
        }
        const shift = Math.min(0, HALF - EDGE - width / 2 - Math.abs(x)) * outward; // keep it inside
        return { x: shift, y: (y >= 0 ? 1 : -1) * (gap + fontSize * 0.6), anchor: "middle" as const };
    };

    return (
        <svg className="map-svg" viewBox={`${-HALF} ${-HALF} ${HALF * 2} ${HALF * 2}`} role="img" aria-label={label}>
            <g className="sectors" aria-hidden="true">
                {CATEGORIES.map((category, c) => {
                    const mid = sectorStart(c) + SPAN / 2;
                    const at = polar(R_CATEGORY, mid);
                    const edge = polar(R_SECTOR, sectorStart(c));
                    const anchor = at.x > 10 ? "end" : at.x < -10 ? "start" : "middle";
                    return (
                        <g key={category} style={{ "--cat": categoryColor(category) } as CSSProperties}>
                            <path className="sector" d={wedge(c)} />
                            <line className="sector-edge" x1={0} y1={0} x2={edge.x} y2={edge.y} />
                            <text
                                className="sector-label"
                                x={at.x}
                                y={at.y}
                                fontSize={categorySize}
                                textAnchor={anchor}
                                dominantBaseline="central"
                            >
                                {category}
                            </text>
                        </g>
                    );
                })}
            </g>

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

            {tools.map((tool) => {
                const { angle, idle, delay } = place.get(tool.id)!;
                const score = state?.scores[tool.id];
                const isMatch = state?.matchIds.has(tool.id) ?? false;
                const isClose = state?.closeIds.has(tool.id) ?? false;
                const isActive = activeId === tool.id;
                const r = entered ? radiusFor(score, isMatch, idle) : 0;
                const { x, y } = polar(r, angle);
                const scoreText = score === undefined ? "" : score.toFixed(2);
                const pos = labelFor(tool.name, scoreText, x, y);

                const classes = [
                    "tool",
                    isMatch && "is-match",
                    isClose && "is-close",
                    !state && "is-idle",
                    !entered && "is-hidden",
                    (labeled.has(tool.id) || isActive) && "has-label",
                    isActive && "is-active",
                ];
                return (
                    <g
                        key={tool.id}
                        className={classes.filter(Boolean).join(" ")}
                        style={{ "--cat": categoryColor(tool.category) } as CSSProperties}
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
                            <g className="drift" style={{ animationDelay: `${delay}s` }}>
                                <circle className="hit" r={small ? 22 : 15} />
                                <circle className="ring" r={small ? 18 : 12} />
                                <circle className="core" r={small ? 10 : 6.5} />
                            </g>
                            <text
                                x={pos.x}
                                y={pos.y}
                                fontSize={fontSize}
                                dominantBaseline="central"
                                textAnchor={pos.anchor}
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
