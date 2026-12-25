export type Tone = "green" | "blue" | "red" | "amber" | "orange" | "purple" | "ghost";

export const TONE: Record<Tone, string> = {
    green: "bg-emerald-500/25 text-emerald-400",
    blue: "bg-sky-500/25 text-sky-400",
    red: "bg-red-500/25 text-red-400",
    amber: "bg-amber-500/25 text-amber-400",
    orange: "bg-orange-500/25 text-orange-400",
    purple: "bg-violet-500/25 text-violet-400",
    ghost: "bg-taupe-500/25 text-taupe-300",
};

export const TONE_HOVER: Record<Tone, string> = {
    green: "hover:bg-emerald-500/35",
    blue: "hover:bg-sky-500/35",
    red: "hover:bg-red-500/35",
    amber: "hover:bg-amber-500/35",
    orange: "hover:bg-orange-500/35",
    purple: "hover:bg-violet-500/35",
    ghost: "hover:bg-taupe-500/35 hover:text-taupe-50",
};

export const TONE_TEXT: Record<Tone, string> = {
    green: "text-emerald-400",
    blue: "text-sky-400",
    red: "text-red-400",
    amber: "text-amber-400",
    orange: "text-orange-400",
    purple: "text-violet-400",
    ghost: "text-taupe-400",
};
