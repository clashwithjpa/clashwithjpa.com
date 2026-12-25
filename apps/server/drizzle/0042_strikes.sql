CREATE TABLE "clan_games_stat_table" (
	"month" text NOT NULL,
	"player_tag" text NOT NULL,
	"start_points" integer NOT NULL,
	"end_points" integer NOT NULL,
	"first_seen_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "clan_games_stat_table_month_player_tag_pk" PRIMARY KEY("month","player_tag")
);
--> statement-breakpoint
CREATE TABLE "clan_season_stat_table" (
	"clan_tag" text NOT NULL,
	"season_id" text NOT NULL,
	"player_tag" text NOT NULL,
	"player_name" text NOT NULL,
	"town_hall" integer NOT NULL,
	"donated" integer DEFAULT 0 NOT NULL,
	"received" integer DEFAULT 0 NOT NULL,
	"wins_start" integer,
	"wins_end" integer,
	"first_seen_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "clan_season_stat_table_clan_tag_season_id_player_tag_pk" PRIMARY KEY("clan_tag","season_id","player_tag")
);
--> statement-breakpoint
CREATE TABLE "strike_config_table" (
	"clan_tag" text PRIMARY KEY NOT NULL,
	"kick_at" real NOT NULL,
	"rules" jsonb NOT NULL,
	"reduce_days" jsonb NOT NULL,
	"reset_months" integer NOT NULL,
	"reduced_until" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strike_post_table" (
	"id" serial PRIMARY KEY NOT NULL,
	"clan_tag" text NOT NULL,
	"kind" text NOT NULL,
	"note" text,
	"items" jsonb,
	"ends_at" timestamp,
	"created_by" text,
	"discord_state" text DEFAULT 'off' NOT NULL,
	"discord_error" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strike_skip_table" (
	"clan_tag" text NOT NULL,
	"source_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "strike_skip_table_clan_tag_source_key_pk" PRIMARY KEY("clan_tag","source_key")
);
--> statement-breakpoint
CREATE TABLE "strike_table" (
	"id" serial PRIMARY KEY NOT NULL,
	"clan_tag" text NOT NULL,
	"player_tag" text NOT NULL,
	"player_name" text NOT NULL,
	"points" real NOT NULL,
	"reason" text NOT NULL,
	"context" text,
	"source_key" text,
	"post_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "strike_clan_source_unique" UNIQUE("clan_tag","source_key")
);
--> statement-breakpoint
ALTER TABLE "clan_season_stat_table" ADD CONSTRAINT "clan_season_stat_table_clan_tag_clan_info_table_coc_clan_tag_fk" FOREIGN KEY ("clan_tag") REFERENCES "public"."clan_info_table"("coc_clan_tag") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "strike_config_table" ADD CONSTRAINT "strike_config_table_clan_tag_clan_info_table_coc_clan_tag_fk" FOREIGN KEY ("clan_tag") REFERENCES "public"."clan_info_table"("coc_clan_tag") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "strike_post_table" ADD CONSTRAINT "strike_post_table_clan_tag_clan_info_table_coc_clan_tag_fk" FOREIGN KEY ("clan_tag") REFERENCES "public"."clan_info_table"("coc_clan_tag") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "strike_post_table" ADD CONSTRAINT "strike_post_table_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strike_skip_table" ADD CONSTRAINT "strike_skip_table_clan_tag_clan_info_table_coc_clan_tag_fk" FOREIGN KEY ("clan_tag") REFERENCES "public"."clan_info_table"("coc_clan_tag") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "strike_table" ADD CONSTRAINT "strike_table_clan_tag_clan_info_table_coc_clan_tag_fk" FOREIGN KEY ("clan_tag") REFERENCES "public"."clan_info_table"("coc_clan_tag") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "strike_table" ADD CONSTRAINT "strike_table_post_id_strike_post_table_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."strike_post_table"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "strike_post_clan_idx" ON "strike_post_table" USING btree ("clan_tag","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "strike_clan_created_idx" ON "strike_table" USING btree ("clan_tag","created_at");--> statement-breakpoint
CREATE INDEX "strike_player_idx" ON "strike_table" USING btree ("player_tag");