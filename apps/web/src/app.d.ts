import "unplugin-icons/types/svelte";

declare global {
    namespace App {
        interface Error {
            errorId?: string;
        }
        interface PageData {
            /** The page does its own padding and scrolling. */
            layout?: "fill";
        }
    }

    interface InstallPromptEvent extends Event {
        prompt(): Promise<unknown>;
    }

    interface WindowEventMap {
        beforeinstallprompt: InstallPromptEvent;
    }

    interface Window {
        installOffer?: InstallPromptEvent;
        jpa?: {
            trackOutbound(url: string): void;
        };
        turnstile?: {
            render(
                container: HTMLElement,
                options: {
                    sitekey: string;
                    size?: "normal" | "compact";
                    theme?: "auto" | "light" | "dark";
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
