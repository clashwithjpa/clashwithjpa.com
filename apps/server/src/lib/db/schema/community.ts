import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, primaryKey, serial, smallint, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { Army } from "../../community/links";
import { user } from "./ba-auth";

const time = (name: string) => timestamp(name, { withTimezone: true, precision: 3 });
export const reportReasons = ["broken_link", "mismatched_image", "abuse"] as const;
export const communityPost = pgTable(
    "community_post",
    {
        id: serial("id").primaryKey(),
        authorUserId: text("author_user_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        kind: text("kind", { enum: ["army", "base"] }).notNull(),
        title: text("title").notNull(),
        notesMarkdown: text("notes_markdown").notNull().default(""),
        visibility: text("visibility", { enum: ["published", "hidden"] })
            .notNull()
            .default("published"),
        pinnedAt: time("pinned_at"),
        pinnedByUserId: text("pinned_by_user_id").references(() => user.id, { onDelete: "set null" }),
        townHall: smallint("town_hall"),
        armyCode: text("army_code"),
        army: jsonb("army_preview").$type<Army>(),
        parserVersion: text("parser_version"),
        dataVersion: text("data_version"),
        layoutId: text("layout_id"),
        layoutType: text("layout_type", { enum: ["HV", "WB"] }),
        imageKey: text("image_key"),
        thumbnailKey: text("thumbnail_key"),
        revision: integer("revision").notNull().default(1),
        createdAt: time("created_at").defaultNow().notNull(),
        updatedAt: time("updated_at").defaultNow().notNull(),
    },
    (t) => [
        check(
            "community_post_fields",
            sql`length(trim(${t.title})) between 1 and 100 and length(${t.notesMarkdown}) <= 4000 and (${t.townHall} is null or ${t.townHall} between 1 and 99) and ${t.visibility} in ('published','hidden')`,
        ),
        check(
            "community_post_shape",
            sql`(
  (${t.kind}='army' and length(${t.armyCode})>0 and jsonb_typeof(${t.army})='object'
  and length(${t.parserVersion})>0 and length(${t.dataVersion})>0
  and num_nonnulls(${t.layoutId},${t.layoutType},${t.imageKey},${t.thumbnailKey})=0)
  or (${t.kind}='base' and ${t.layoutType} in ('HV','WB') and ${t.townHall} is not null
  and ${t.layoutId} ~ ('^TH' || ${t.townHall} || ':' || ${t.layoutType} || ':[A-Za-z0-9_-]+$')
  and length(${t.imageKey})>0 and length(${t.thumbnailKey})>0
  and num_nonnulls(${t.armyCode},${t.army},${t.parserVersion},${t.dataVersion})=0)
 ) is true`,
        ),
        check(
            "community_post_pin",
            sql`(${t.pinnedAt} is null and ${t.pinnedByUserId} is null) or (${t.pinnedAt} is not null and ${t.visibility}='published')`,
        ),
        index("community_pin_idx")
            .on(t.kind, t.pinnedAt.desc())
            .where(sql`${t.pinnedAt} is not null`),
        index("community_feed_idx")
            .on(t.kind, t.createdAt.desc(), t.id.desc())
            .where(sql`${t.visibility}='published'`),
        index("community_th_idx")
            .on(t.kind, t.townHall, t.createdAt.desc(), t.id.desc())
            .where(sql`${t.visibility}='published'`),
        index("community_author_idx").on(t.authorUserId, t.kind, t.createdAt.desc(), t.id.desc()),
    ],
);
export const communityReport = pgTable(
    "community_report",
    {
        id: serial("id").primaryKey(),
        postId: integer("post_id")
            .notNull()
            .references(() => communityPost.id, { onDelete: "cascade" }),
        reporterUserId: text("reporter_user_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        postRevision: integer("post_revision").notNull(),
        reason: text("reason", { enum: reportReasons }).notNull(),
        createdAt: time("created_at").defaultNow().notNull(),
        resolvedAt: time("resolved_at"),
        resolvedByUserId: text("resolved_by_user_id").references(() => user.id, { onDelete: "set null" }),
    },
    (t) => [
        check("community_report_reason", sql`${t.reason} in ('broken_link','mismatched_image','abuse')`),
        uniqueIndex("community_open_report_idx")
            .on(t.postId, t.reporterUserId, t.reason)
            .where(sql`${t.resolvedAt} is null`),
        index("community_report_post_idx").on(t.postId),
        index("community_report_open_idx")
            .on(t.createdAt, t.id)
            .where(sql`${t.resolvedAt} is null`),
    ],
);

export const communityLike = pgTable(
    "community_like",
    {
        postId: integer("post_id")
            .notNull()
            .references(() => communityPost.id, { onDelete: "cascade" }),
        userId: text("user_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        createdAt: time("created_at").defaultNow().notNull(),
    },
    (t) => [primaryKey({ columns: [t.postId, t.userId] }), index("community_like_user_idx").on(t.userId)],
);

export const communityComment = pgTable(
    "community_comment",
    {
        id: serial("id").primaryKey(),
        postId: integer("post_id")
            .notNull()
            .references(() => communityPost.id, { onDelete: "cascade" }),
        authorUserId: text("author_user_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        content: text("content").notNull(),
        visibility: text("visibility", { enum: ["published", "hidden"] })
            .notNull()
            .default("published"),
        revision: integer("revision").notNull().default(1),
        createdAt: time("created_at").defaultNow().notNull(),
        updatedAt: time("updated_at").defaultNow().notNull(),
    },
    (t) => [
        check(
            "community_comment_fields",
            sql`length(trim(${t.content})) between 1 and 1000 and ${t.visibility} in ('published','hidden') and ${t.revision} > 0`,
        ),
        index("community_comment_post_idx").on(t.postId, t.id.desc()),
        index("community_comment_author_idx").on(t.authorUserId),
    ],
);

export const communityCommentReport = pgTable(
    "community_comment_report",
    {
        id: serial("id").primaryKey(),
        commentId: integer("comment_id")
            .notNull()
            .references(() => communityComment.id, { onDelete: "cascade" }),
        reporterUserId: text("reporter_user_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        commentRevision: integer("comment_revision").notNull(),
        createdAt: time("created_at").defaultNow().notNull(),
        resolvedAt: time("resolved_at"),
        resolvedByUserId: text("resolved_by_user_id").references(() => user.id, { onDelete: "set null" }),
    },
    (t) => [
        uniqueIndex("community_comment_open_report_idx")
            .on(t.commentId, t.reporterUserId)
            .where(sql`${t.resolvedAt} is null`),
        index("community_comment_report_idx").on(t.commentId),
    ],
);
