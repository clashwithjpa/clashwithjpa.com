import type { Component } from "svelte";
import { UAParser } from "ua-parser-js";
import LogosChrome from "~icons/logos/chrome";
import LogosFirefox from "~icons/logos/firefox";
import LogosInternetexplorer from "~icons/logos/internetexplorer";
import LogosEdge from "~icons/logos/microsoft-edge";
import LogosOpera from "~icons/logos/opera";
import LogosSafari from "~icons/logos/safari";
import LogosVivaldiIcon from "~icons/logos/vivaldi-icon";
import TablerBrowser from "~icons/tabler/browser";
import TablerDeviceDesktop from "~icons/tabler/device-desktop";
import TablerDeviceMobile from "~icons/tabler/device-mobile";
import TablerDeviceTablet from "~icons/tabler/device-tablet";

export interface SessionRow {
    id: string;
    token: string;
    createdAt: string | Date;
    updatedAt: string | Date;
    expiresAt: string | Date;
    location?: string | null;
    userAgent?: string | null;
    impersonatedBy?: string | null;
}

const BROWSER_ICONS: [match: string, icon: Component][] = [
    ["chrome", LogosChrome],
    ["firefox", LogosFirefox],
    ["edge", LogosEdge],
    ["opera", LogosOpera],
    ["safari", LogosSafari],
    ["vivaldi", LogosVivaldiIcon],
    ["ie", LogosInternetexplorer],
];

export function describeClient(userAgent: string | null | undefined) {
    const { browser, os, device } = new UAParser(userAgent ?? "").getResult();
    const name = browser.name?.replace(/^Mobile /, "") ?? "Unknown Browser";
    const [deviceName, DeviceIcon] =
        device.type === "mobile"
            ? ["Mobile", TablerDeviceMobile]
            : device.type === "tablet"
              ? ["Tablet", TablerDeviceTablet]
              : ["Desktop", TablerDeviceDesktop];
    return {
        os: os.name ?? "Unknown OS",
        browser: name,
        BrowserIcon: BROWSER_ICONS.find(([match]) => name.toLowerCase().includes(match))?.[1] ?? TablerBrowser,
        device: deviceName as string,
        DeviceIcon: DeviceIcon as Component,
    };
}

export const isExpired = (session: SessionRow) => new Date(session.expiresAt).getTime() <= Date.now();
