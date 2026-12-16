ALTER TYPE "public"."list_type" ADD VALUE 'wishlist';--> statement-breakpoint
ALTER TABLE "todo_items" ADD COLUMN "reserved_by" text;--> statement-breakpoint
ALTER TABLE "todo_items" ADD COLUMN "reserved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "todo_items" ADD COLUMN "reserved_guest" text;--> statement-breakpoint
ALTER TABLE "todo_lists" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "todo_lists" ADD CONSTRAINT "todo_lists_share_token_unique" UNIQUE("share_token");