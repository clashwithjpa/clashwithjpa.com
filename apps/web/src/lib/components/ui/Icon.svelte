<script module lang="ts">
    // `no-inline` keeps these small files out of the JS bundle.
    const files = import.meta.glob<string>("../../assets/icons/**/*.avif", { eager: true, query: "?url&no-inline", import: "default" });
    const url = (name: string) => files[`../../assets/icons/${name}.avif`];
</script>

<script lang="ts">
    import { cn } from "#lib/utils.js";

    interface IconProps {
        name: string;
        class?: string;
    }
    let { name, class: className = "" }: IconProps = $props();
</script>

<div class={cn("size-full shrink-0 bg-cover bg-no-repeat", className)} style="background-image: url('{url(name)}');"></div>
