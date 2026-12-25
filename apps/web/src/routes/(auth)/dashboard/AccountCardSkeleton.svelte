<div class="contents" aria-hidden="true">
    <div class="order-1 flex min-w-0 flex-1 basis-60 items-center gap-3">
        <div class="size-16 shrink-0 skeleton rounded-2xl"></div>
        <div class="flex min-w-0 flex-1 flex-col">
            <div class="flex h-6 items-center"><div class="h-4 w-28 skeleton"></div></div>
            <div class="flex h-5 items-center"><div class="h-3 w-20 skeleton"></div></div>
            <div class="mt-1 flex h-5 items-center"><div class="h-3 w-32 max-w-full skeleton"></div></div>
        </div>
    </div>
    <div class="order-2 grid w-full grid-cols-2 gap-3 @md:grid-cols-4 @2xl:order-3">
        {#each { length: 4 }, i (i)}
            <div class="flex h-9 items-center gap-2.5">
                <div class="size-8 shrink-0 skeleton rounded-xl"></div>
                <div class="flex flex-col gap-1.5">
                    <div class="h-3.5 w-12 skeleton"></div>
                    <div class="h-2.5 w-16 skeleton"></div>
                </div>
            </div>
        {/each}
    </div>
    <div class="order-3 flex w-full gap-1.5 @2xl:order-2 @2xl:w-auto @2xl:pr-10">
        {#each { length: 6 }, i (i)}<div class="h-13 w-10 skeleton rounded-xl"></div>{/each}
    </div>
</div>
