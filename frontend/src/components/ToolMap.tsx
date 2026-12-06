import { type CSSProperties, useEffect, useRef, useState } from "react";
import { CATEGORIES, topIds } from "../search/catalog";
import { THRESHOLD, THRESHOLD_TEXT } from "../search/rank";
import type { Tool } from "../search/types";

// The map is drawn in pixels: the viewBox matches the container, centered on the query,
// so text keeps its real size while the circles grow with the space available.
const MARGIN = 4; // space between the sector circle and the edge of the container
// before any search the dots sit outside the match line, at staggered distances (share of the map radius)
const IDLE_RADII = [0.46, 0.63, 0.54, 0.7, 0.5, 0.59];
const LABELED = 8; // the best scoring tools get a label; the rest are dots with a tooltip
const LABELED_SMALL = 5; // fewer on small maps
const EDGE = 6; // labels stay at least this far from the edge of the map
const LEADER_MIN = 3; // a label moved further than this from its dot gets a leader line
const CHAR_RATIO = 0.56; // rough width of an Inter character per unit of font size

/** Subtle sector colors, one per category, picked to sit apart from the amber accent and the match blue. */
const PALETTE = ["#9d8cff", "#4fd1c5", "#ff8fa8", "#b5e27a", "#d48bff", "#d9c3a0"];
export const categoryColor = (category: string) => PALETTE[CATEGORIES.indexOf(category) % PALETTE.length];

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

/** Radii and text sizes for a map of the given size, in pixels. */
function geometry(width: number, height: number) {
    const half = Math.max(120, Math.min(width, height) / 2 - MARGIN);
    const fontSize = half < 240 ? 12 : half < 320 ? 13 : 14;
    const rMatch = half * 0.42;
    return {
        half,
        fontSize,
        categorySize: fontSize - 1,
        dot: Math.min(7, Math.max(5, half / 52)),
        rMatch,
        perUnit: rMatch / (1 - THRESHOLD), // a score equal to THRESHOLD lands exactly on the match line
        rMin: fontSize * 3.4, // keeps dots clear of the query dot and its caption
        rMax: half - fontSize * 2.6, // very low (negative) scores are pinned here, inside the category labels
        rSector: half,
        rCategory: half - fontSize * 1.3,
    };
}
type Geometry = ReturnType<typeof geometry>;

function radiusFor(score: number | undefined, isMatch: boolean, idle: number, g: Geometry): number {
    if (score === undefined) return idle * g.half;
    const r = (1 - score) * g.perUnit;
    // matches from the whole-word fallback sit just inside the line even when their score is lower
    if (isMatch && r > g.rMatch) return g.rMatch - 10;
    return Math.min(g.rMax, Math.max(g.rMin, r));
}

function wedge(index: number, r: number): string {
    const a = polar(r, sectorStart(index));
    const b = polar(r, sectorStart(index) + SPAN);
    return `M0 0 L${a.x} ${a.y} A${r} ${r} 0 0 1 ${b.x} ${b.y} Z`;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const overlaps = (a: Box, b: Box, pad = 0) =>
    a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.y0 < b.y1 + pad && b.y0 < a.y1 + pad;
const around = (x: number, y: number, rx: number, ry = rx): Box => ({ x0: x - rx, y0: y - ry, x1: x + rx, y1: y + ry });

type LabelItem = { id: number; x: number; y: number; width: number };
type LabelSpot = { side: 1 | -1; dy: number };

/**
 * Places labels one by one, in priority order. Each label goes on the outer side of its dot when it can,
 * otherwise it is nudged up or down (or flipped to the other side) until it clears the labels already
 * placed, the fixed obstacles and the labeled dots. Covering an unlabeled dot or crossing a match line
 * (sampled as points along each ray) is allowed but costs extra.
 */
function placeLabels(
    items: LabelItem[],
    obstacles: Box[],
    dots: { id: number; x: number; y: number; hard: boolean }[],
    rays: { x: number; y: number }[],
    bounds: Box,
    height: number,
    gap: number,
    dotSize: number,
): Map<number, LabelSpot> {
    const spots = new Map<number, LabelSpot>();
    const placed: Box[] = [];
    const reach = Math.ceil((height * 4) / 2);
    for (const item of items) {
        const preferred: 1 | -1 = item.x >= 0 ? 1 : -1;
        let best: { spot: LabelSpot; box: Box; cost: number } | null = null;
        for (const side of [preferred, -preferred as 1 | -1]) {
            for (let step = 0; step <= reach; step++) {
                for (const dy of step === 0 ? [0] : [step * 2, -step * 2]) {
                    const cy = item.y + dy;
                    const x0 = side > 0 ? item.x + gap : item.x - gap - item.width;
                    const box = { x0, y0: cy - height / 2, x1: x0 + item.width, y1: cy + height / 2 };
                    if (box.x0 < bounds.x0 || box.x1 > bounds.x1 || box.y0 < bounds.y0 || box.y1 > bounds.y1) continue;
                    if (placed.some((other) => overlaps(box, other, 2))) continue;
                    if (obstacles.some((other) => overlaps(box, other, 4))) continue;
                    let covered = 0;
                    let blocked = false;
                    for (const dot of dots) {
                        if (dot.id === item.id || !overlaps(box, around(dot.x, dot.y, dotSize + 1))) continue;
                        if (dot.hard) blocked = true;
                        covered++;
                    }
                    if (blocked) continue;
                    const crossed = rays.filter((p) => p.x > box.x0 && p.x < box.x1 && p.y > box.y0 && p.y < box.y1).length;
                    const cost = Math.abs(dy) + (side === preferred ? 0 : 24) + covered * 30 + crossed * 6;
                    if (!best || cost < best.cost) best = { spot: { side, dy }, box, cost };
                }
            }
        }
        if (best) {
            spots.set(item.id, best.spot);
            placed.push(best.box);
        } else {
            spots.set(item.id, { side: preferred, dy: 0 }); // nowhere free: keep it next to its dot
        }
    }
    return spots;
}

let canvas: CanvasRenderingContext2D | null = null;
/** Width of a line of text in pixels, measured with the page font (a rough estimate if canvas is unavailable). */
function textWidth(text: string, size: number, weight = 400): number {
    canvas ??= document.createElement("canvas").getContext("2d");
    if (!canvas) return text.length * size * CHAR_RATIO;
    canvas.font = `${weight} ${size}px Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    return canvas.measureText(text).width;
}

/** Size of an element, kept up to date as it resizes. */
function useSize<T extends Element>() {
    const ref = useRef<T>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const observer = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect;
            setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, []);
    return [ref, size] as const;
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
    const [boxRef, { width, height }] = useSize<HTMLDivElement>();
    const entered = useEntered() && width > 0;
    const [place] = useState(() => layout(tools));
    const g = geometry(width, height);
    const { half, fontSize, categorySize } = g;
    const noteSize = fontSize - 2;
    const small = half < 240;
    // on phones the pill shows only the number; the legend names the line
    const noteText = half < 200 ? THRESHOLD_TEXT : `match line ${THRESHOLD_TEXT}`;
    const noteW = textWidth(noteText, noteSize, 600) + 14;
    const noteH = noteSize + 8;
    const labeled = new Set(state ? [...state.matchIds, ...topIds(state.scores, small ? LABELED_SMALL : LABELED)] : []);
    const halfW = Math.max(width / 2, half);
    const halfH = Math.max(height / 2, half);

    // final dot positions, before the CSS transition gets them there
    const at = new Map(
        tools.map((tool) => {
            const { angle, idle } = place.get(tool.id)!;
            const r = entered ? radiusFor(state?.scores[tool.id], state?.matchIds.has(tool.id) ?? false, idle, g) : 0;
            return [tool.id, polar(r, angle)] as const;
        }),
    );
    // the match line is named in a pill on the horizontal gap between two sectors (right or left side),
    // on the dashed circle or just outside it: wherever it covers the fewest dots
    const noteSpots = [0, 1].flatMap((shift) =>
        [1, -1].map((side) => side * (g.rMatch + shift * (noteW / 2 + 4))),
    );
    const noteHits = (x: number) =>
        [...at.values()].filter((p) => overlaps(around(x, 0, noteW / 2, noteH / 2), around(p.x, p.y, g.dot + 2))).length;
    const note = {
        x: noteSpots.reduce((best, x) => (noteHits(x) < noteHits(best) ? x : best)),
        w: noteW,
        h: noteH,
    };
    const labelGap = g.dot + 8;
    const labelHeight = Math.round(fontSize * 1.3);
    const scoreOf = (id: number) => state?.scores[id] ?? -Infinity;
    const isMatchId = (id: number) => state?.matchIds.has(id) ?? false;
    // matches first, then the closest tools, then the one under the pointer
    const order = [...labeled].sort((a, b) => Number(isMatchId(b)) - Number(isMatchId(a)) || scoreOf(b) - scoreOf(a));
    if (activeId !== null && !labeled.has(activeId)) order.push(activeId);
    const items = order.flatMap((id) => {
        const tool = tools.find((t) => t.id === id);
        if (!tool) return [];
        const weight = isMatchId(id) ? 700 : 400;
        const score = state?.scores[id];
        const width =
            textWidth(tool.name, fontSize, weight) +
            (score === undefined ? 0 : fontSize * 0.4 + textWidth(score.toFixed(2), fontSize, weight));
        return [{ id, ...at.get(id)!, width: width + 2 }];
    });
    const caption = { y: 9 + fontSize + 4, w: textWidth("your query", fontSize, 600) };
    const obstacles: Box[] = [
        around(0, 0, 13),
        { x0: -caption.w / 2 - 2, y0: caption.y - fontSize, x1: caption.w / 2 + 2, y1: caption.y + fontSize * 0.3 },
        around(note.x, 0, note.w / 2, note.h / 2),
        ...CATEGORIES.map((category, c) => {
            const p = polar(g.rCategory, sectorStart(c) + SPAN / 2);
            const w = textWidth(category.toUpperCase(), categorySize, 600) + category.length * categorySize * 0.06;
            const x0 = p.x > 10 ? p.x - w : p.x < -10 ? p.x : p.x - w / 2;
            return { x0, y0: p.y - categorySize * 0.7, x1: x0 + w, y1: p.y + categorySize * 0.7 };
        }),
    ];
    const spots = placeLabels(
        items,
        obstacles,
        tools.map((tool) => ({ id: tool.id, ...at.get(tool.id)!, hard: labeled.has(tool.id) })),
        [...(state?.matchIds ?? [])].flatMap((id) => {
            const end = at.get(id)!;
            const steps = Math.floor(Math.hypot(end.x, end.y) / 6);
            return Array.from({ length: steps }, (_, k) => ({ x: (end.x * k) / steps, y: (end.y * k) / steps }));
        }),
        { x0: -halfW + EDGE, y0: -halfH + EDGE, x1: halfW - EDGE, y1: halfH - EDGE },
        labelHeight,
        labelGap,
        g.dot,
    );

    return (
        <div className="map-box" ref={boxRef}>
        <svg
            className="map-svg"
            width={halfW * 2}
            height={halfH * 2}
            viewBox={`${-halfW} ${-halfH} ${halfW * 2} ${halfH * 2}`}
            role="img"
            aria-label={label}
        >
            <g className="sectors" aria-hidden="true">
                {CATEGORIES.map((category, c) => {
                    const mid = sectorStart(c) + SPAN / 2;
                    const at = polar(g.rCategory, mid);
                    const edge = polar(g.rSector, sectorStart(c));
                    const anchor = at.x > 10 ? "end" : at.x < -10 ? "start" : "middle";
                    return (
                        <g key={category} style={{ "--cat": categoryColor(category) } as CSSProperties}>
                            <path className="sector" d={wedge(c, g.rSector)} />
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

            <circle className="match-line" r={g.rMatch} />
            <g className="match-note" transform={`translate(${note.x} 0)`}>
                <rect x={-note.w / 2} y={-note.h / 2} width={note.w} height={note.h} rx={note.h / 2} />
                <text fontSize={noteSize} textAnchor="middle" dominantBaseline="central">{noteText}</text>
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
                const r = entered ? radiusFor(score, isMatch, idle, g) : 0;
                const { x, y } = at.get(tool.id)!;
                const scoreText = score === undefined ? "" : score.toFixed(2);
                const spot = spots.get(tool.id) ?? { side: x >= 0 ? 1 : -1, dy: 0 };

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
                                <circle className="hit" r={g.dot + 9} />
                                <circle className="ring" r={g.dot + 5} />
                                <circle className="core" r={g.dot} />
                            </g>
                            {Math.abs(spot.dy) > LEADER_MIN && (
                                <line
                                    className="leader"
                                    x1={spot.side * (g.dot + 2)}
                                    y1={0}
                                    x2={spot.side * (labelGap - 3)}
                                    y2={spot.dy}
                                />
                            )}
                            <text
                                x={spot.side * labelGap}
                                y={spot.dy}
                                fontSize={fontSize}
                                dominantBaseline="central"
                                textAnchor={spot.side > 0 ? "start" : "end"}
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
                <circle r={9} />
                <text y={9 + fontSize + 4} fontSize={fontSize} textAnchor="middle">your query</text>
            </g>
        </svg>
        </div>
    );
}
