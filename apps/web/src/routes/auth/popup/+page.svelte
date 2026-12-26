<script lang="ts">
    import { AUTH_POPUP_CHANNEL, type AuthPopupMessage } from "#lib/auth.js";
    import CocBtn from "#lib/components/ui/coc/CocBtn.svelte";
    import CocCard from "#lib/components/ui/coc/CocCard.svelte";
    import { LINKS } from "#lib/utils/links.js";
    import { page } from "$app/state";
    import { onMount } from "svelte";
    import SimpleIconsDiscord from "~icons/simple-icons/discord";

    type Problem = { title: string; text: string; discord?: boolean };

    const EXPIRED: Problem = {
        title: "That sign-in expired",
        text: "It took too long or was opened twice. Close this window and press Login again.",
    };
    const PROBLEMS: Record<string, Problem> = {
        access_denied: {
            title: "You cancelled the sign-in",
            text: "Nothing was changed. Close this window and press Login again when you're ready.",
        },
        BANNED_USER: { title: "This account is banned", text: "If you think that's a mistake, talk to staff on our Discord.", discord: true },
        account_not_linked: {
            title: "This email is already in use",
            text: "Another Discord account uses this email here. If it's your old one, send staff its username so they can remove it. Or switch this Discord to a new email and log in again.",
            discord: true,
        },
        email_not_verified: {
            title: "Verify your email first",
            text: "Your Discord needs a verified email. Verify it in Discord under User Settings, My Account, then log in again.",
        },
        invalid_code: EXPIRED,
        state_invalid: EXPIRED,
        state_mismatch: EXPIRED,
        state_not_found: EXPIRED,
        state_security_mismatch: EXPIRED,
    };
    const UNKNOWN: Problem = {
        title: "Sign-in didn't go through",
        text: "Close this window and try again. If it keeps happening, send staff the code below on Discord.",
        discord: true,
    };

    const error = page.url.searchParams.get("error");
    const known = error ? PROBLEMS[error] : undefined;
    const problem = error ? (known ?? UNKNOWN) : null;
    let stillOpen = $state(false);

    function close() {
        window.close();
        // Browsers refuse to close a tab the site didn't open.
        setTimeout(() => location.assign("/"), 300);
    }

    onMount(() => {
        const message: AuthPopupMessage = error ? { type: "error", error } : { type: "signed-in" };
        const channel = new BroadcastChannel(AUTH_POPUP_CHANNEL);
        channel.postMessage(message);
        channel.close();

        // Browsers only let a script close windows a script opened, so this page may stay open.
        if (!error) window.close();
        const timer = setTimeout(() => (stillOpen = true), 300);
        return () => clearTimeout(timer);
    });
</script>

<svelte:head>
    <title>JPA | Signing in</title>
    <meta name="robots" content="noindex" />
</svelte:head>

<main class="grid min-h-dvh place-items-center bg-taupe-950 p-4 font-coc">
    {#if error || stillOpen}
        <CocCard variant="panel" class="w-full max-w-sm" contentClass="flex flex-col items-center gap-3 p-6 text-center">
            <h1 class="text-2xl font-black text-white text-outline">{problem?.title ?? "You're signed in"}</h1>
            <p class="text-sm text-parchment/80">
                {problem?.text ?? "You can close this window and head back."}
            </p>
            {#if error && !known}
                <p class="rounded-lg px-3 py-1.5 font-mono text-xs wrap-anywhere text-parchment/60 coc-slot">{error}</p>
            {/if}
            <div class="flex gap-2">
                <CocBtn variant="orange" size="sm" onclick={close}>Close</CocBtn>
                {#if problem?.discord}
                    <CocBtn variant="blurple" size="sm" href={LINKS.discord} target="_blank"><SimpleIconsDiscord /> Ask staff</CocBtn>
                {:else}
                    <CocBtn variant="green" size="sm" href="/">Back to JPA</CocBtn>
                {/if}
            </div>
        </CocCard>
    {/if}
</main>
