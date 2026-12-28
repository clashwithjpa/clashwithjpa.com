let offer = $state.raw<InstallPromptEvent | null>(null);

export const canInstall = () => offer !== null;

// `preventDefault` would hide the browser's own install banner on phones.
export function watchInstall() {
    offer = window.installOffer ?? null;
    addEventListener("beforeinstallprompt", (event) => (offer = event));
    addEventListener("appinstalled", () => (offer = null));
}

export function installApp() {
    offer?.prompt().catch(console.error);
    offer = null;
}
