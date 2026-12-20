CREATE TABLE "community_comment" (
	"id" serial PRIMARY KEY NOT NULL,
	"post_id" integer NOT NULL,
	"author_user_id" text NOT NULL,
	"content" text NOT NULL,
	"visibility" text DEFAULT 'published' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_comment_fields" CHECK (length(trim("community_comment"."content")) between 1 and 1000 and "community_comment"."visibility" in ('published','hidden') and "community_comment"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "community_comment_report" (
	"id" serial PRIMARY KEY NOT NULL,
	"comment_id" integer NOT NULL,
	"reporter_user_id" text NOT NULL,
	"comment_revision" integer NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp (3) with time zone,
	"resolved_by_user_id" text
);
--> statement-breakpoint
CREATE TABLE "community_like" (
	"post_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_like_post_id_user_id_pk" PRIMARY KEY("post_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "community_post" ADD COLUMN "pinned_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "community_post" ADD COLUMN "pinned_by_user_id" text;--> statement-breakpoint
ALTER TABLE "community_comment" ADD CONSTRAINT "community_comment_post_id_community_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."community_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_comment" ADD CONSTRAINT "community_comment_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_comment_report" ADD CONSTRAINT "community_comment_report_comment_id_community_comment_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."community_comment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_comment_report" ADD CONSTRAINT "community_comment_report_reporter_user_id_user_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_comment_report" ADD CONSTRAINT "community_comment_report_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_like" ADD CONSTRAINT "community_like_post_id_community_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."community_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "community_like" ADD CONSTRAINT "community_like_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_comment_post_idx" ON "community_comment" USING btree ("post_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "community_comment_author_idx" ON "community_comment" USING btree ("author_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "community_comment_open_report_idx" ON "community_comment_report" USING btree ("comment_id","reporter_user_id") WHERE "community_comment_report"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "community_comment_report_idx" ON "community_comment_report" USING btree ("comment_id");--> statement-breakpoint
CREATE INDEX "community_like_user_idx" ON "community_like" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "community_post" ADD CONSTRAINT "community_post_pinned_by_user_id_user_id_fk" FOREIGN KEY ("pinned_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_pin_idx" ON "community_post" USING btree ("kind","pinned_at" DESC NULLS LAST) WHERE "community_post"."pinned_at" is not null;--> statement-breakpoint
ALTER TABLE "community_post" ADD CONSTRAINT "community_post_pin" CHECK (("community_post"."pinned_at" is null and "community_post"."pinned_by_user_id" is null) or ("community_post"."pinned_at" is not null and "community_post"."visibility"='published'));