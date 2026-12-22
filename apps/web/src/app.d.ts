import "unplugin-icons/types/svelte";

declare global {
    namespace App {
        interface Error {
            errorId?: string;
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
