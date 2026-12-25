import { authClient } from "#lib/auth.js";
import { toast } from "#lib/toast.js";
import { goto } from "$app/navigation";

export async function signOut() {
    const { error } = await authClient.signOut();
    if (error) toast.error("Couldn't sign out", { description: error.message });
    else await goto("/");
}

export async function stopImpersonating(refetch?: () => unknown) {
    const { error } = await authClient.admin.stopImpersonating();
    if (error) {
        toast.error("Failed to stop impersonating", { description: error.message });
        return;
    }
    await refetch?.();
    toast.success("Stopped impersonating");
    await goto("/admin/users", { refreshAll: true });
}

export const canFullscreen = () => document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === "function";

export function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(console.error);
}
