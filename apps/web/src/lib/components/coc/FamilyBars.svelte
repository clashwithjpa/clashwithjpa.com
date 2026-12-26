<script lang="ts">
    import { BarChart, Bars, LinearGradient } from "layerchart";

    let {
        data,
        isRoster,
        gradient,
    }: {
        data: { label: string; level: number; value: number }[];
        isRoster: boolean;
        gradient: [string, string, string];
    } = $props();

    // LayerChart haloes text in the surface colour by default, which smears the outlined font.
    const axisText = "fill-parchment/70 stroke-transparent font-coc text-xs";
</script>

<BarChart
    {data}
    orientation={isRoster ? "horizontal" : "vertical"}
    x={isRoster ? "value" : "label"}
    y={isRoster ? "label" : "value"}
    xDomain={isRoster ? [0, 50] : undefined}
    padding={isRoster ? { top: 8, left: 96, right: 48, bottom: 24 } : { top: 28, left: 36, bottom: 24 }}
    series={[{ key: "value", label: isRoster ? "Members" : "Players", color: gradient[1] }]}
    labels={{
        placement: "outside",
        format: (v: number) => (isRoster ? `${v}/50` : `${v}`),
        class: "fill-white stroke-transparent font-coc text-sm font-bold",
    }}
    props={{
        xAxis: { tickLabelProps: { class: axisText } },
        yAxis: { tickLabelProps: { class: axisText } },
        tooltip: { item: { format: (v: number) => (isRoster ? `${v} of 50 seats` : `${v}`) } },
    }}
    style="--color-surface-content: rgba(246, 223, 186, 0.25)"
>
    {#snippet marks()}
        <LinearGradient stops={isRoster ? [...gradient].reverse() : gradient} vertical={!isRoster}>
            {#snippet children({ gradient: fill })}
                <Bars {fill} radius={4} rounded="edge" />
            {/snippet}
        </LinearGradient>
    {/snippet}
</BarChart>
