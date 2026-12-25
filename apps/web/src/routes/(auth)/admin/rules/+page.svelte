<script lang="ts">
    import ReadmeEditor from "#lib/components/ui/ReadmeEditor.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { setRules } from "@repo/clashofclans-client";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();

    async function save(rules: string) {
        try {
            await setRules({ body: { rules }, throwOnError: true });
            toast.success("Rules saved");
            return true;
        } catch (e) {
            toast.error("Failed to save the rules", { description: errorMessage(e) || "Something went wrong" });
            return false;
        }
    }
</script>

<Seo title="Admin Rules" description="Edit the rules for your server" />

<ReadmeEditor title="Rules" value={data.rules.data.rules || ""} onSave={save} />
