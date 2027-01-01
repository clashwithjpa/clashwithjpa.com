<script lang="ts">
    import PlayerRow from "#lib/components/cwl/PlayerRow.svelte";
    import WarDays from "#lib/components/cwl/WarDays.svelte";
    import type { RosterMember, WarDay } from "#lib/utils/roster.js";

    let { member, days, note, onOpen }: { member: RosterMember; days: WarDay[]; note?: string; onOpen: (userId: string) => void } = $props();
</script>

<li class="pb-2 transition-colors duration-200 hover:bg-taupe-700/40">
    <PlayerRow {...member} {note} {onOpen} class="min-h-0 pt-2 pb-0.5 hover:bg-transparent" />
    <WarDays {days} marks={member.days} class="pl-15" />
</li>
