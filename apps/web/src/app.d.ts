import "unplugin-icons/types/svelte";

declare global {
    namespace App {
        interface Error {
            errorId?: string;
        }
    }

    interface Window {
        // Injected by the Rybbit tracking script in app.html. Absent if the script is blocked, so every call site guards with `?.`.
        rybbit?: {
            clearUserId(): void;
            getUserId(): string | null;
        };
    }
}

export {};
