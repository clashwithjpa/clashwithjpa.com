<script lang="ts">
    let { photo = false }: { photo?: boolean } = $props();
</script>

<div class="flex flex-col gap-4 rounded-3xl bg-taupe-900 p-5" aria-hidden="true">
    <div class="flex items-center gap-3">
        <div class="size-10 shrink-0 skeleton rounded-full"></div>
        <div class="flex flex-1 flex-col gap-2">
            <div class="h-4 w-3/5 skeleton"></div>
            <div class="h-3 w-2/5 skeleton"></div>
        </div>
    </div>
    {#if photo}
        <div class="aspect-video skeleton rounded-2xl"></div>
    {:else}
        <div class="flex flex-wrap gap-2.5">
            {#each { length: 8 }, i (i)}<div class="size-11 skeleton rounded-xl"></div>{/each}
        </div>
        <div class="h-10 skeleton rounded-2xl"></div>
    {/if}
    <div class="flex items-center gap-2">
        <div class="h-8 w-14 skeleton rounded-xl"></div>
        <div class="h-8 w-14 skeleton rounded-xl"></div>
        <div class="ml-auto h-8 w-30 skeleton rounded-xl"></div>
    </div>
</div>
