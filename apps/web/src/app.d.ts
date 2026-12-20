import "unplugin-icons/types/svelte";

declare global {
    namespace App {
        interface Error {
            errorId?: string;
        }
    }

    interface Window {
        rybbit?: {
            clearUserId(): void;
            getUserId(): string | null;
        };
    }
}

export {};
