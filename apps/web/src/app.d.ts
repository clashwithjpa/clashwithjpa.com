import "unplugin-icons/types/svelte";

declare global {
    namespace App {
        interface Error {
            errorId?: string;
        }
        interface PageData {
            /** `flush` drops the padding, `fill` also stops scrolling. */
            layout?: "flush" | "fill";
        }
    }

    interface Window {
        jpa?: {
            trackOutbound(url: string): void;
        };
        turnstile?: {
            render(
                container: HTMLElement,
                options: {
                    sitekey: string;
                    callback?: (token: string) => void;
                    "expired-callback"?: () => void;
                    "error-callback"?: () => void;
                },
            ): string | undefined;
            reset(widgetId: string): void;
            remove(widgetId: string): void;
        };
    }
}

export {};
