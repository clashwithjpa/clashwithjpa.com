export function spotlight(card: HTMLElement, onSeen?: () => void) {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fits = card.offsetHeight < innerHeight * 0.75;
    card.scrollIntoView({ block: fits ? "center" : "start", behavior: still ? "auto" : "smooth" });

    // The missing first and last keyframes ease from and back to whatever the card looks like then.
    const hold = (look: Keyframe): Keyframe[] => [
        { ...look, offset: 0.15, easing: "linear" },
        { ...look, offset: 0.6, easing: "ease-in-out" },
    ];
    const timing = { duration: 2200 };

    const seen = new IntersectionObserver(
        ([entry]) => {
            if (!entry?.isIntersecting) return;
            seen.disconnect();
            onSeen?.();
            for (const other of card.parentElement?.children ?? []) if (other !== card) other.animate(hold({ opacity: 0.3 }), timing);
            card.animate(hold({ backgroundColor: "color-mix(in oklab, var(--color-taupe-800) 60%, var(--color-taupe-900))" }), timing);
        },
        { threshold: 0.4 },
    );
    seen.observe(card);
}
