CREATE TABLE "cwl_roster_table" (
	"season_id" integer NOT NULL,
	"clan_tag" text NOT NULL,
	"members" jsonb NOT NULL,
	"days" jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "cwl_roster_table_season_id_clan_tag_pk" PRIMARY KEY("season_id","clan_tag")
);
--> statement-breakpoint
ALTER TABLE "cwl_roster_table" ADD CONSTRAINT "cwl_roster_table_season_id_cwl_season_table_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."cwl_season_table"("id") ON DELETE cascade ON UPDATE no action;