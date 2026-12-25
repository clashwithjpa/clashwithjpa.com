export type Size = { width: number; height: number };
type Rest = { flare: number; corner: number; waist: number };

const ISLAND: Rest = { flare: 24, corner: 24, waist: 0.72 };
const SPREAD = 170;
const HEADROOM = 1.1;
// Bezier match for the site's `superellipse(1.4)` corners.
const SQUIRCLE = 0.72;

const mix = (from: number, to: number, at: number) => from + (to - from) * at;
const clamp = (value: number) => Math.min(Math.max(value, 0), 1);

export const dim = (at: number) => (at < 1 ? { opacity: clamp((at - 0.3) / 0.5), scale: mix(0.94, 1, at) } : {});

/** What's out of the edge so far, `at` 0 being a wide, low swell and 1 the finished shape. */
function gather(width: number, height: number, at: number, room: number, rest: Rest) {
    const body = width * mix(rest.waist, 1, at);
    const flare = Math.max(rest.flare, Math.min(mix(SPREAD, rest.flare, at ** 0.8), (room - body) / 2));
    return { height, at, rest, body, flare, width: body + flare * 2 };
}

function outline({ height, at, rest, body, flare, width }: ReturnType<typeof gather>, center: number, base: number, below = 0) {
    const lean = 1 - at;
    const corner = Math.min(mix(body / 2, rest.corner, at ** 0.6), body / 2);
    const settled = at ** 6;
    const foot = mix(height / 2, Math.min(rest.flare, height / 2), settled);
    const top = mix(height / 2, Math.min(rest.corner, height / 2), settled);

    const start = center - width / 2;
    const end = start + width;
    const left = start + flare;
    const right = end - flare;
    const peak = base - height;

    const footReach = mix(0.5, 0.55, at) * flare;
    const footPull = mix(0.35, 0.55, at) * foot;
    const topPull = mix(0.35, SQUIRCLE, at) * top;
    const topReach = mix(0.6, SQUIRCLE, at) * corner;
    const slope = (lean * Math.min(flare, corner)) / Math.max(height / 2, 1);

    const n = (value: number) => value.toFixed(2);
    return [
        `M${n(start)} ${n(base)}`,
        `C${n(start + footReach)} ${n(base)} ${n(left - slope * footPull)} ${n(base - foot + footPull)} ${n(left)} ${n(base - foot)}`,
        `L${n(left)} ${n(peak + top)}`,
        `C${n(left + slope * topPull)} ${n(peak + top - topPull)} ${n(left + corner - topReach)} ${n(peak)} ${n(left + corner)} ${n(peak)}`,
        `L${n(right - corner)} ${n(peak)}`,
        `C${n(right - corner + topReach)} ${n(peak)} ${n(right - slope * topPull)} ${n(peak + top - topPull)} ${n(right)} ${n(peak + top)}`,
        `L${n(right)} ${n(base - foot)}`,
        `C${n(right + slope * footPull)} ${n(base - foot + footPull)} ${n(end - footReach)} ${n(base)} ${n(end)} ${n(base)}`,
        below && `L${n(end)} ${n(base + below)} L${n(start)} ${n(base + below)}`,
        "Z",
    ]
        .filter(Boolean)
        .join(" ");
}

export function liquid(size: Size, rise: number, room: number): Size & { path: string; rose: number } {
    const rose = size.height * Math.max(rise, 0);
    const shape = gather(size.width, rose, clamp(rise), room, ISLAND);
    // The box keeps its size while the outline moves inside it, so rising never triggers layout.
    const width = Math.max(shape.width, Math.min(size.width + SPREAD * 2, room));
    const height = size.height * HEADROOM;
    return { width, height, path: outline(shape, width / 2, height), rose };
}

const SHEET_CORNER = 32;
const SHEET_GATHER = 0.45;

/** A drawer's outline with `rose` pixels of it out of the edge. `grip` 0 lets go of the edge. */
export function liquidSheet(size: Size, rose: number, room: number, grip: number): { path: string; at: number } {
    const at = size.height ? clamp(rose / (size.height * SHEET_GATHER)) : 0;
    const flare = Math.min(SHEET_CORNER, Math.max(room - size.width, 0) / 2) * clamp(grip);
    const shape = gather(size.width, rose, at, room, { flare, corner: SHEET_CORNER, waist: 0.92 });
    return { path: outline(shape, size.width / 2, rose, 2000), at };
}
