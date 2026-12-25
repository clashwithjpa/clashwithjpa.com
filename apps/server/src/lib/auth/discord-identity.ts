import { db } from "@/lib/db";
import { account, user } from "@/lib/db/schema";
import { APIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";

type DiscordProfile = { id: string; email?: string | null; verified?: boolean };

/** Discord also sends emails nobody has verified. */
export async function verifiedDiscordEmail(profile: DiscordProfile): Promise<{ email: string; emailVerified: boolean }> {
    if (!profile.verified || !profile.email) {
        throw new APIError("FORBIDDEN", { code: "email_not_verified", message: "Verify your email on Discord first" });
    }
    const email = profile.email.toLowerCase();
    const [member] = await db
        .select({ email: user.email, emailVerified: user.emailVerified })
        .from(account)
        .innerJoin(user, eq(user.id, account.userId))
        .where(and(eq(account.providerId, "discord"), eq(account.accountId, profile.id)));

    // Emails are unique here, so switching to a taken one would lock this member out.
    if (member && member.email !== email && (await db.$count(user, eq(user.email, email)))) return member;
    return { email, emailVerified: true };
}
