UPDATE "settings_table" SET "privacy_content" =
replace(replace(replace("privacy_content",
$o$together with any notes recorded by clan staff during review.$o$,
$n$together with any notes recorded by clan staff during review.
- Clan member records. For every player in our clans, including players who have never signed in: in-game name, town hall, donations, attack wins and Clan Games points. We use these to check clan requirements.
- Strikes. The points clan staff give a player for breaking clan rules, with the reason and the date. Staff decide on every strike, the site only suggests them.$n$),
$o$- Supercell — we query the official Clash of Clans API$o$,
$n$- Everyone — the strike log of each clan is public. It shows the in-game name, the strikes and the reasons. If the player is linked to an account here, it also shows that account's display name, avatar and role. Staff can post the same strikes and reminders in a channel of the community Discord server.
- Supercell — we query the official Clash of Clans API$n$),
$o$On deletion of your account we remove your profile,$o$,
$n$Clan member records are deleted 120 days after they were last updated. Strikes stay in the clan's log until staff remove them, also after you delete your account, but your account's display name and avatar are no longer shown with them. On deletion of your account we remove your profile,$n$)
WHERE "id" = 1 AND "privacy_content" IS NOT NULL;
