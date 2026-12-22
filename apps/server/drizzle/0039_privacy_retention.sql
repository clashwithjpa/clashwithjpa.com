UPDATE "audit_log_table" SET "context" = "context" - 'userAgent' WHERE "context" ? 'userAgent';
--> statement-breakpoint
UPDATE "settings_table" SET "privacy_content" =
replace(replace(replace(replace(replace(replace(replace("privacy_content",
$o$- Session records. Technical details associated with each sign-in, including network and browser information, so that active sessions can be managed and misuse investigated.$o$,
$n$- Session records. The IP address, approximate location (city, region and country) and browser of each sign-in, so that you can recognise your active sessions and misuse can be investigated. The location is shown only to you, not to staff.$n$),
$o$- Supercell — we query the official Clash of Clans API for the player tags you link.$o$,
$n$- Supercell — we query the official Clash of Clans API for the player tags you link. These requests may pass through the RoyaleAPI proxy.
- ClashKing — we request war history for our clans from its API, and some game images load directly from its servers, which therefore receive your IP address.
- Discord's image servers — avatars load directly from Discord, which therefore receives your IP address.$n$),
$o$- Sentry — our error monitoring. When a fault occurs, a report is sent containing the affected page and the technical details of the error.$o$,
$n$- Error monitoring — we run this software on our own server. When a fault occurs, it receives a report containing the affected page and the technical details of the error.$n$),
$o$Session records are retained until the session expires.$o$,
$n$Session records are deleted within a day of the session expiring. Only the date you were last active is kept.$n$),
$o$Administrative audit logs are retained for longer, as their purpose is accountability: they record which staff member performed which action, and are deliberately preserved when the corresponding account is removed. On deletion of your account we remove your profile and linked game data; audit entries identifying you are retained for that accountability purpose.$o$,
$n$Administrative audit logs, which record which staff member performed which action, are deleted after 30 days. On deletion of your account we remove your profile, applications, bonus history and linked game data. Audit entries that mention you are kept until they reach 30 days, so that staff remain accountable for their actions.$n$),
$o$It records the pages visited, the sources visitors arrive from, outbound links followed, and general characteristics such as browser, device type and country. It sets no cookies and does not track visitors across other websites. Rather than storing a persistent identifier, it derives one from a key that is regenerated each day and then discarded, so activity cannot be linked from one day to the next.$o$,
$n$It records the pages visited, the sources visitors arrive from, the websites that outbound links lead to, and general characteristics such as browser, device type, screen size, language, network provider and approximate location (city, region and country). It sets no cookies, does not track visitors across other websites, and is never told who is signed in. Your IP address is not stored. It is combined with your browser details and a key that changes every day to produce a random-looking identifier, so your visits are not linked from one day to the next.$n$),
$o$We use cookies solely to keep you signed in.$o$,
$n$We use cookies solely to keep you signed in. Display preferences, such as the sidebar width, are stored in your browser and never sent to us.$n$)
WHERE "id" = 1 AND "privacy_content" IS NOT NULL;
