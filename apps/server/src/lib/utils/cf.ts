import { config } from "@/lib/config";

export async function verifyTurnstileToken(token: string | null | undefined): Promise<boolean> {
    if (!token) return false;
    try {
        const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
            method: "POST",
            signal: AbortSignal.timeout(10_000),
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                secret: config.JPA_TURNSTILE_SECRET_KEY,
                response: token,
            }),
        });
        const data = (await response.json()) as { success: boolean };
        return data.success;
    } catch {
        return false;
    }
}
