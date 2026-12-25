<script lang="ts" module>
    import SolarCrownMinimalistic from "~icons/solar/crown-minimalistic-bold-duotone";
    import SolarCrownStar from "~icons/solar/crown-star-bold-duotone";
    import SolarDocumentText from "~icons/solar/document-text-bold-duotone";
    import SolarQuestionCircle from "~icons/solar/question-circle-bold-duotone";
    import SolarVerifiedCheck from "~icons/solar/verified-check-bold-duotone";
    import SolarWrench from "~icons/solar/wrench-bold-duotone";

    export const ROLE_DETAILS = {
        unverified: { label: "Unverified", variant: "ghost", icon: SolarQuestionCircle },
        verified: { label: "Verified", variant: "green", icon: SolarVerifiedCheck },
        reviewer: { label: "Reviewer", variant: "purple", icon: SolarDocumentText },
        manager: { label: "Manager", variant: "blue", icon: SolarWrench },
        admin: { label: "Admin", variant: "amber", icon: SolarCrownMinimalistic },
        superadmin: { label: "Superadmin", variant: "red", icon: SolarCrownStar },
    } as const;

    export const roleOptions = Object.entries(ROLE_DETAILS).map(([value, details]) => ({
        label: details.label,
        value,
        icon: details.icon,
        variant: details.variant,
        tone: details.variant,
    }));
</script>

<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import type { Role } from "#lib/config/roles.js";

    let { role, class: className = "" }: { role: Role | string; class?: string } = $props();

    let details = $derived(ROLE_DETAILS[role as keyof typeof ROLE_DETAILS] || ROLE_DETAILS.unverified);
</script>

<Badge variant={details.variant as any} content={details.label} icon={details.icon} class={className} />
