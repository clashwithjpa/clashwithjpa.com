<script lang="ts">
    import fallenKing from "#lib/assets/art/fallen-king.avif?w=256;512;768&format=avif&enhanced";
    import goblinFacepalm from "#lib/assets/art/goblin-facepalm.avif";
    import sneakyGoblin from "#lib/assets/art/sneaky-goblin.avif?w=256;512;768&format=avif&enhanced";
    import { signInWithDiscord } from "#lib/auth.js";
    import CocBtn from "#lib/components/ui/coc/CocBtn.svelte";
    import CocCard from "#lib/components/ui/coc/CocCard.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { LINKS } from "#lib/utils/links.js";
    import { page } from "$app/state";
    import SimpleIconsDiscord from "~icons/simple-icons/discord";

    type Scene = { art: typeof sneakyGoblin | string; framed?: boolean; alt: string; title: string; quips: string[] };

    const SCENES: Record<"missing" | "denied" | "broken" | "other", Scene> = {
        missing: {
            art: sneakyGoblin,
            alt: "A goblin tiptoeing away",
            title: "This page got looted",
            quips: [
                "A goblin got here first. Every last byte, gone.",
                "We scouted every base in the war. This one doesn't exist.",
                "Not even the Clan Castle troops could find it.",
            ],
        },
        denied: {
            art: goblinFacepalm,
            framed: true,
            alt: "A goblin facepalming next to a hog",
            title: "Domain Expansion: Restricted Area",
            quips: [
                "Throughout heaven and earth, only the right roles may pass. Yours isn't one of them. Yet.",
                "You walked straight into the domain. The sure-hit is a 403.",
            ],
        },
        broken: {
            art: fallenKing,
            framed: true,
            alt: "The Grand Warden holding an umbrella over a fallen Barbarian King",
            title: "The server fell in battle",
            quips: [
                "The Warden's holding the umbrella while our builders revive it. Give it a moment.",
                "Two stars, zero percent. Something broke on our side, not yours.",
            ],
        },
        other: {
            art: sneakyGoblin,
            alt: "A goblin tiptoeing away",
            title: "That attack didn't land",
            quips: ["Something about this request made the goblins nervous. Try again from the village."],
        },
    };

    const status = $derived(page.status);
    const scene = $derived(
        status === 404 ? SCENES.missing : status === 401 || status === 403 ? SCENES.denied : status >= 500 ? SCENES.broken : SCENES.other,
    );
    const quip = $derived(scene.quips[[...page.url.pathname].reduce((h, c) => h + c.charCodeAt(0), 0) % scene.quips.length]);
    // "Whoops!" is the generic message hooks.client.ts gives unexpected errors.
    const detail = $derived(
        page.error?.message && !["Not Found", "Internal Error", "Forbidden", "Unauthorized", "Whoops!"].includes(page.error.message)
            ? page.error.message
            : null,
    );
</script>

<Seo title={`${status} · ${scene.title}`} description={quip} />

<main class="relative isolate flex size-full items-center justify-center overflow-y-auto bg-taupe-950 px-4 py-10 font-coc">
    <enhanced:img
        src="#lib/assets/winter-hunt.avif?w=960;1920;2880&format=avif"
        sizes="max(100vw, 174vh)"
        alt=""
        class="fixed inset-0 -z-20 size-full object-cover"
    />
    <div class="fixed inset-0 -z-10 bg-taupe-950/40"></div>

    <CocCard class="w-full max-w-3xl" contentClass="grid items-center gap-6 p-6 md:grid-cols-[minmax(0,16rem)_1fr] md:gap-8 md:p-8">
        <enhanced:img
            src={scene.art}
            sizes="16rem"
            alt={scene.alt}
            class={["mx-auto w-40 select-none md:w-full", scene.framed && "rounded-xl border border-black shadow-[0_0_0_1px_#000]"]}
        />

        <div class="flex flex-col items-center gap-4 text-center md:items-start md:text-left">
            <span class="rounded-md bg-[#3b2416] px-2 py-0.5 text-xs font-bold tracking-widest text-[#ffcd6a] uppercase">Error {status}</span>
            <h1 class="text-3xl leading-tight font-black text-white text-outline md:text-4xl">{scene.title}</h1>
            <p class="text-base text-parchment/85">{quip}</p>
            {#if detail}
                <p class="rounded-lg px-3 py-2 font-mono text-xs wrap-anywhere text-parchment/70 coc-slot">{detail}</p>
            {/if}
            {#if status >= 500 && page.error?.errorId}
                <p class="font-mono text-xs text-parchment/50">Error ID: {page.error.errorId}</p>
            {/if}
            <div class="flex flex-wrap items-center justify-center gap-3 pt-2 md:justify-start">
                <CocBtn variant="green" size="sm" href="/">Back to the village</CocBtn>
                {#if status === 401}
                    <CocBtn variant="blurple" size="sm" onclick={() => signInWithDiscord()}>
                        <SimpleIconsDiscord /> Sign in
                    </CocBtn>
                {:else if status >= 500}
                    <CocBtn variant="orange" size="sm" onclick={() => location.reload()}>Try again</CocBtn>
                    <CocBtn variant="blurple" size="sm" href={LINKS.discord} target="_blank"><SimpleIconsDiscord /> Report it</CocBtn>
                {:else}
                    <CocBtn variant="orange" size="sm" onclick={() => history.back()}>Go back</CocBtn>
                {/if}
            </div>
        </div>
    </CocCard>
</main>
