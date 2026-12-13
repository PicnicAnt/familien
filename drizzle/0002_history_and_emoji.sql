CREATE TABLE "list_item_history" (
	"list_id" uuid NOT NULL,
	"key" text NOT NULL,
	"text" text NOT NULL,
	"emoji" text,
	"times_completed" integer DEFAULT 1 NOT NULL,
	"last_completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "list_item_history_list_id_key_pk" PRIMARY KEY("list_id","key")
);
--> statement-breakpoint
ALTER TABLE "grocery_categories" ADD COLUMN "emoji" text;--> statement-breakpoint
ALTER TABLE "todo_items" ADD COLUMN "emoji" text;--> statement-breakpoint
ALTER TABLE "list_item_history" ADD CONSTRAINT "list_item_history_list_id_todo_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."todo_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Items already ticked off become history, so autocomplete has something to suggest from day one.
INSERT INTO "list_item_history" ("list_id", "key", "text", "times_completed", "last_completed_at")
SELECT DISTINCT ON ("list_id", "key") "list_id", "key", "text", 1, coalesce("completed_at", "created_at")
FROM (
  SELECT "list_id", lower(regexp_replace(trim("text"), '\s+', ' ', 'g')) AS "key", trim("text") AS "text", "completed_at", "created_at"
  FROM "todo_items" WHERE "is_done"
) AS "done"
ORDER BY "list_id", "key", coalesce("completed_at", "created_at") DESC
ON CONFLICT DO NOTHING;
