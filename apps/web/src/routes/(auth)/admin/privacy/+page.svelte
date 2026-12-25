<script lang="ts">
    import ReadmeEditor from "#lib/components/ui/ReadmeEditor.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { setPrivacy } from "@repo/clashofclans-client";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();

    async function save(privacy: string) {
        try {
            await setPrivacy({ body: { privacy }, throwOnError: true });
            toast.success("Privacy policy saved");
            return true;
        } catch (e) {
            toast.error("Failed to save the privacy policy", { description: errorMessage(e) || "Something went wrong" });
            return false;
        }
    }
</script>

<Seo title="Admin Privacy Policy" description="Edit the site privacy policy" />

<ReadmeEditor title="Privacy policy" value={data.privacy.data.privacy || ""} onSave={save} />
