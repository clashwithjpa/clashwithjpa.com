CREATE TABLE "community_post" (
	"id" serial PRIMARY KEY NOT NULL,
	"author_user_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"notes_markdown" text DEFAULT '' NOT NULL,
	"visibility" text DEFAULT 'published' NOT NULL,
	"town_hall" smallint,
	"army_code" text,
	"army_preview" jsonb,
	"parser_version" text,
	"data_version" text,
	"layout_id" text,
	"layout_type" text,
	"image_key" text,
	"thumbnail_key" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_post_fields" CHECK (length(trim("community_post"."title")) between 1 and 100 and length("community_post"."notes_markdown") <= 4000 and ("community_post"."town_hall" is null or "community_post"."town_hall" between 1 and 99) and "community_post"."visibility" in ('published','hidden')),
	CONSTRAINT "community_post_shape" CHECK ((
  ("community_post"."kind"='army' and length("community_post"."army_code")>0 and jsonb_typeof("community_post"."army_preview")='object'
  and length("community_post"."parser_version")>0 and length("community_post"."data_version")>0
  and num_nonnulls("community_post"."layout_id","community_post"."layout_type","community_post"."image_key","community_post"."thumbnail_key")=0)
  or ("community_post"."kind"='base' and "community_post"."layout_type" in ('HV','WB') and "community_post"."town_hall" is not null
  and "community_post"."layout_id" ~ ('^TH' || "community_post"."town_hall" || ':' || "community_post"."layout_type" || ':[A-Za-z0-9_-]+$')
  and length("community_post"."image_key")>0 and length("community_post"."thumbnail_key")>0
  and num_nonnulls("community_post"."army_code","community_post"."army_preview","community_post"."parser_version","community_post"."data_version")=0)
 ) is true)
);
--> statement-breakpoint
CREATE TABLE "community_report" (
	"id" serial PRIMARY KEY NOT NULL,
	"post_id" integer NOT NULL,
	"reporter_user_id" text NOT NULL,
	"post_revision" integer NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp (3) with time zone,
	"resolved_by_user_id" text,
	CONSTRAINT "community_report_reason" CHECK ("community_report"."reason" in ('broken_link','mismatched_image','abuse'))
);
--> statement-breakpoint
ALTER TABLE "community_post" ADD CONSTRAINT "community_post_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_report" ADD CONSTRAINT "community_report_post_id_community_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."community_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_report" ADD CONSTRAINT "community_report_reporter_user_id_user_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_report" ADD CONSTRAINT "community_report_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_feed_idx" ON "community_post" USING btree ("kind","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "community_post"."visibility"='published';--> statement-breakpoint
CREATE INDEX "community_th_idx" ON "community_post" USING btree ("kind","town_hall","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "community_post"."visibility"='published';--> statement-breakpoint
CREATE INDEX "community_author_idx" ON "community_post" USING btree ("author_user_id","kind","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "community_open_report_idx" ON "community_report" USING btree ("post_id","reporter_user_id","reason") WHERE "community_report"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "community_report_post_idx" ON "community_report" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX "community_report_open_idx" ON "community_report" USING btree ("created_at","id") WHERE "community_report"."resolved_at" is null;