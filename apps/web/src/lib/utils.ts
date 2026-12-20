import { isResponseError } from "@repo/clashofclans-client/client";
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge reads `text-outline` as a text colour and would drop any `text-white` before it.
const twMerge = extendTailwindMerge<"text-outline">({
    extend: { classGroups: { "text-outline": ["text-outline"] } },
});

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

// oxlint-disable-next-line typescript/no-explicit-any
export type WithoutChild<T> = T extends { child?: any } ? Omit<T, "child"> : T;
// oxlint-disable-next-line typescript/no-explicit-any
export type WithoutChildren<T> = T extends { children?: any } ? Omit<T, "children"> : T;
export type WithoutChildrenOrChild<T> = WithoutChildren<WithoutChild<T>>;
export type WithElementRef<T, U extends HTMLElement = HTMLElement> = T & {
    ref?: U | null;
};

// Treats 0 as missing.
export function num(...vals: (number | null | undefined)[]) {
    return vals.find((v) => v != null && v !== 0) ?? null;
}

// Treats "" as missing.
export function str(...vals: (string | null | undefined)[]) {
    return vals.find((v) => v != null && v !== "") ?? null;
}

export function getOrdinal(n: number) {
    const s = ["th", "st", "nd", "rd"],
        v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function formatDate(dateStr?: string | undefined | null | Date) {
    if (!dateStr) return "";
    const date = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
    const day = getOrdinal(date.getDate());
    const month = date.toLocaleString("en-US", { month: "long" }).toWellFormed();
    const year = date.getFullYear();
    return `${day} ${month} ${year}`;
}

export function formatDateTime(dateStr?: string | undefined | null | Date) {
    if (!dateStr) return "";
    const date = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
    let hours = date.getHours();
    const minutes = date.getMinutes();
    const ampm = hours >= 12 ? "pm" : "am";
    hours = hours % 12;
    hours = hours ? hours : 12;
    const minStr = minutes === 0 ? "" : `:${minutes.toString().padStart(2, "0")}`;
    return `${formatDate(dateStr)} at ${hours}${minStr}${ampm}`;
}

export function formatRelativeTime(dateStr?: string | undefined | null | Date) {
    if (!dateStr) return "";
    const date = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
    const seconds = Math.round((Date.now() - date.getTime()) / 1000);
    if (seconds < 45) return "just now";
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.round(hours / 24);
    if (days < 7) return `${days}d ago`;
    return formatDate(date);
}

export function formatTimeLeft(value: string | Date) {
    const minutes = Math.max(1, Math.round((new Date(value).getTime() - Date.now()) / 60_000));
    if (minutes < 60) return `in ${minutes}m`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `in ${hours}h`;
    return `in ${Math.round(hours / 24)}d`;
}

function toDate(value: unknown): Date {
    if (value && typeof value === "object" && "toDate" in value) {
        const fn = (value as { toDate?: unknown }).toDate;
        if (typeof fn === "function") return (fn as () => Date).call(value);
    }
    return new Date(value as string | number | Date);
}

export function fromArkValue(val: unknown): Date | Date[] | null {
    if (!val) return null;

    if (Array.isArray(val)) {
        return val.map(toDate);
    }

    return toDate(val);
}

export function errorMessage(error: unknown): string | undefined {
    if (isResponseError(error)) return errorMessage(error.data) ?? error.message;
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    if (error && typeof error === "object") {
        const { message, error: apiError } = error as { message?: unknown; error?: unknown };
        if (typeof message === "string") return message;
        if (typeof apiError === "string") return apiError;
    }
    return undefined;
}
