import { toast } from "#lib/toast.js";
import { details, listNames } from "#lib/utils/names.js";
import type { DmCwlClanMissingResponse } from "@repo/clashofclans-client";

type Person = DmCwlClanMissingResponse["data"]["people"][number];

export function reportDms(people: Person[]) {
    const named = (status: Person["status"]) => people.filter((p) => p.status === status).map((p) => p.name);
    const sent = named("sent");
    const closed = named("closed");
    const recent = named("recent");
    const failed = named("failed");
    const later = named("later");
    const description = details(
        closed.length > 0 && `${listNames(closed)} can't get DMs from the bot`,
        recent.length > 0 && `${listNames(recent)} already got one`,
        failed.length > 0 && `Discord didn't take the one for ${listNames(failed)}`,
        later.length > 0 && `Try ${listNames(later)} again in a few minutes`,
    );
    if (sent.length) toast.success(sent.length === 1 ? `DM sent to ${sent[0]}` : `DM sent to ${sent.length} people`, { description });
    else if (recent.length === people.length) toast.info("No DM sent", { description });
    else toast.error("No DM sent", { description });
}
