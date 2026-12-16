/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Component, ComponentProps } from "svelte";
import Busy from "./Busy.svelte";
import Egg from "./Egg.svelte";
import Impersonation from "./Impersonation.svelte";
import Music from "./Music.svelte";
import Toast from "./Toast.svelte";

export type ActivityDef = {
    component: Component<any>;
    priority: number;
    duration?: number;
    single?: boolean;
    dismissOnClick?: boolean;
};

// NOTE: activity components must not import the island store, or the store and this registry import each other.
export const ACTIVITIES = {
    alert: { component: Toast, priority: 50, duration: 6000, single: true, dismissOnClick: true },
    toast: { component: Toast, priority: 40, duration: 3200, single: true, dismissOnClick: true },
    busy: { component: Busy, priority: 30 },
    impersonation: { component: Impersonation, priority: 20 },
    music: { component: Music, priority: 10 },
    egg: { component: Egg, priority: 0, duration: 4500, dismissOnClick: true },
} satisfies Record<string, ActivityDef>;

export type ActivityKind = keyof typeof ACTIVITIES;
export type ActivityProps<K extends ActivityKind> = ComponentProps<(typeof ACTIVITIES)[K]["component"]>;
