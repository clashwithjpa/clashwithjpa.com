<script lang="ts">
    import {
        actionRow,
        container,
        hexToAccentColor,
        linkButton,
        section,
        serializeComponentEmbed,
        textDisplay,
        thumbnail,
        type ComponentEmbedPayload,
        type Container,
        type LinkButton,
    } from "#lib/discord/component-embed.js";
    import { LINKS } from "#lib/utils/links.js";
    import { page } from "$app/state";

    interface Props {
        title?: string;
        description?: string;
        buttons?: { label: string; url: string; emoji?: string }[];
        extraButtons?: boolean;
        noindex?: boolean;
        embed?: Container;
    }
    let { title = "", description = "", buttons = [], extraButtons = true, noindex = false, embed }: Props = $props();

    const SITE = "Clash With JPA";
    const ACCENT = "#26C2D5";
    const LOGO_ALT = "JPA crest";

    const origin = $derived(page.url.origin);
    const canonical = $derived(`${origin}${page.url.pathname === "/" ? "/" : page.url.pathname.replace(/\/$/, "")}`);
    const fullTitle = $derived(title ? `${title} | ${SITE}` : `${SITE} | FWA Clans`);
    const logo = $derived(`${origin}/logo.webp`);
    const hidden = $derived(noindex || page.status >= 400 || !!page.route.id?.startsWith("/(auth)") || !!page.route.id?.startsWith("/auth"));

    let cardButtons = $derived.by((): LinkButton[] => {
        const all = [...buttons];
        if (extraButtons) {
            all.push({ label: "Apply", url: `${origin}/dashboard/apply`, emoji: "📝" });
            if (LINKS.discord) all.push({ label: "Discord", url: LINKS.discord, emoji: "💬" });
        }
        const unique = all.filter((b, i) => all.findIndex((o) => o.url === b.url) === i);
        // An action row holds at most five buttons.
        return unique.slice(0, 5).map((b) => linkButton(b.label, b.url, b.emoji));
    });

    let card = $derived.by((): Container =>
        container(
            [
                section([textDisplay(`## [${title || SITE}](${canonical})\n${description}`)], thumbnail(logo, LOGO_ALT)),
                ...(cardButtons.length ? [actionRow(cardButtons)] : []),
            ],
            hexToAccentColor(ACCENT),
        ),
    );

    let componentEmbedJson = $derived(serializeComponentEmbed({ component: embed ?? card } satisfies ComponentEmbedPayload));

    let jsonLd = $derived(
        JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
                {
                    "@type": "Organization",
                    "@id": `${origin}/#organization`,
                    name: SITE,
                    alternateName: "JPA",
                    url: `${origin}/`,
                    logo,
                    ...(LINKS.discord ? { sameAs: [LINKS.discord] } : {}),
                },
                {
                    "@type": "WebSite",
                    "@id": `${origin}/#website`,
                    url: `${origin}/`,
                    name: SITE,
                    inLanguage: "en",
                    publisher: { "@id": `${origin}/#organization` },
                },
                {
                    "@type": "WebPage",
                    "@id": `${canonical}#webpage`,
                    url: canonical,
                    name: fullTitle,
                    description,
                    inLanguage: "en",
                    isPartOf: { "@id": `${origin}/#website` },
                    primaryImageOfPage: { "@type": "ImageObject", url: logo },
                    ...(title
                        ? {
                              breadcrumb: {
                                  "@type": "BreadcrumbList",
                                  itemListElement: [
                                      { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
                                      { "@type": "ListItem", position: 2, name: title, item: canonical },
                                  ],
                              },
                          }
                        : {}),
                },
            ],
        }).replace(/</g, "\\u003c"),
    );
</script>

<svelte:head>
    <title>{fullTitle}</title>
    <meta name="description" content={description} />
    <meta name="robots" content={hidden ? "noindex, nofollow" : "index, follow, max-image-preview:large"} />
    {#if !hidden}
        <link rel="canonical" href={canonical} />
    {/if}
    <link rel="icon" type="image/webp" href="/logo.webp" />
    <link rel="apple-touch-icon" href="/logo.webp" />
    <meta name="theme-color" content="#3a2314" />
    <meta name="author" content="JPA" />

    <meta property="og:type" content="website" />
    <meta property="og:site_name" content={SITE} />
    <meta property="og:locale" content="en_US" />
    <meta property="og:url" content={canonical} />
    <meta property="og:title" content={title || SITE} />
    <meta property="og:description" content={description} />
    <meta property="og:image" content={logo} />
    <meta property="og:image:type" content="image/webp" />
    <meta property="og:image:width" content="348" />
    <meta property="og:image:height" content="348" />
    <meta property="og:image:alt" content={LOGO_ALT} />

    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content={title || SITE} />
    <meta name="twitter:description" content={description} />
    <meta name="twitter:image" content={logo} />
    <meta name="twitter:image:alt" content={LOGO_ALT} />

    {#if !hidden}
        <!-- Built from our own strings, with < escaped. -->
        {@html `<script type="application/ld+json">${jsonLd}<` + "/script>"}
    {/if}
    <!-- componentEmbedJson contains server-generated JSON. -->
    {@html `<script id="discord:component-embed" type="application/json">${componentEmbedJson}<` + "/script>"}
</svelte:head>
