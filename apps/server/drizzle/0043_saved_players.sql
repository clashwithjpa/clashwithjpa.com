ALTER TABLE "clan_info_table" ADD COLUMN "coc_clan_badge" text;--> statement-breakpoint
ALTER TABLE "coc_account_table" ADD COLUMN "player_name" text;--> statement-breakpoint
ALTER TABLE "coc_account_table" ADD COLUMN "clan_tag" text;--> statement-breakpoint
ALTER TABLE "coc_account_table" ADD COLUMN "clan_name" text;--> statement-breakpoint
ALTER TABLE "coc_account_table" ADD COLUMN "clan_badge" text;--> statement-breakpoint
ALTER TABLE "coc_account_table" ADD COLUMN "clan_role" text;--> statement-breakpoint
ALTER TABLE "coc_account_table" ADD COLUMN "seen_at" timestamp;--> statement-breakpoint
ALTER TABLE "cwl_clan_info_table" ADD COLUMN "coc_clan_leader_tag" text;--> statement-breakpoint
ALTER TABLE "cwl_clan_info_table" ADD COLUMN "coc_clan_badge" text;--> statement-breakpoint
UPDATE "coc_account_table" a SET "player_name" = c."coc_account_name" FROM (SELECT DISTINCT ON ("coc_account_tag") "coc_account_tag", "coc_account_name" FROM "cwl_application_table" ORDER BY "coc_account_tag", "applied_at" DESC) c WHERE c."coc_account_tag" = a."coc_account_tag";
