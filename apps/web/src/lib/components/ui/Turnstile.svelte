<script module lang="ts">
    const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

    let loading: Promise<void> | undefined;

    function loadScript() {
        if (window.turnstile) return Promise.resolve();

        loading ??= new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = SCRIPT_URL;
            script.async = true;
            script.onload = () => resolve();
            script.onerror = () => {
                script.remove();
                loading = undefined;
                reject(new Error("Failed to load Turnstile"));
            };
            document.head.append(script);
        });
        return loading;
    }
</script>

<script lang="ts">
    let { siteKey, token = $bindable(null), class: className }: { siteKey: string; token?: string | null; class?: string } = $props();

    let widgetId: string | undefined;

    // A token works once, so call this after every submit.
    export function reset() {
        token = null;
        if (widgetId) window.turnstile?.reset(widgetId);
    }

    function renderWidget(node: HTMLDivElement) {
        const sitekey = siteKey;
        let removed = false;

        loadScript()
            .then(() => {
                if (removed) return;
                widgetId = window.turnstile?.render(node, {
                    sitekey,
                    callback: (value) => (token = value),
                    "expired-callback": () => (token = null),
                    "error-callback": () => (token = null),
                });
            })
            .catch(console.error);

        return () => {
            removed = true;
            if (widgetId) window.turnstile?.remove(widgetId);
            widgetId = undefined;
        };
    }
</script>

<div {@attach renderWidget} class={className}></div>
