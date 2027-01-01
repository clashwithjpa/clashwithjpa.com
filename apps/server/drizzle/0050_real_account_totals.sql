ALTER TABLE "coc_account_table" ALTER COLUMN "capital_gold_looted" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "coc_account_table" ALTER COLUMN "capital_gold_looted" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "coc_account_table" ALTER COLUMN "capital_gold_contributed" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "coc_account_table" ALTER COLUMN "capital_gold_contributed" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "coc_account_table" DROP COLUMN "total_donated";--> statement-breakpoint
ALTER TABLE "coc_account_table" DROP COLUMN "total_received";--> statement-breakpoint
ALTER TABLE "coc_account_table" DROP COLUMN "clan_games";--> statement-breakpoint
ALTER TABLE "coc_account_table" DROP COLUMN "activity_score";--> statement-breakpoint
-- Sheet numbers, not the game's. Clearing `levels_at` has the sync ask for the real ones right away.
UPDATE "coc_account_table" SET "capital_gold_looted" = NULL, "capital_gold_contributed" = NULL, "levels_at" = NULL;
