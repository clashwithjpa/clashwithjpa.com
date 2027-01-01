ALTER TABLE "coc_account_table" ADD COLUMN "levels" integer[];--> statement-breakpoint
ALTER TABLE "coc_account_table" ADD COLUMN "levels_at" timestamp;--> statement-breakpoint
ALTER TABLE "coc_account_table" ADD COLUMN "fwa_weight" integer;--> statement-breakpoint
ALTER TABLE "coc_account_table" ADD COLUMN "fwa_levels" integer[];--> statement-breakpoint
-- The FWA sync covers everyone in a family clan, so the weights saved there are FWA's.
UPDATE "coc_account_table" SET "fwa_weight" = "war_weight"
WHERE "war_weight" > 0 AND NOT "is_external" AND "clan_tag" IN (SELECT "coc_clan_tag" FROM "clan_info_table");
