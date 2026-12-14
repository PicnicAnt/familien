CREATE TABLE "list_item_ticks" (
	"list_id" uuid NOT NULL,
	"key" text NOT NULL,
	"day" date NOT NULL,
	CONSTRAINT "list_item_ticks_list_id_key_day_pk" PRIMARY KEY("list_id","key","day")
);
--> statement-breakpoint
ALTER TABLE "list_item_ticks" ADD CONSTRAINT "list_item_ticks_list_id_todo_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."todo_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Start from what is known: the day each remembered item was last ticked off.
INSERT INTO "list_item_ticks" ("list_id", "key", "day")
SELECT "list_id", "key", ("last_completed_at" at time zone 'Europe/Copenhagen')::date FROM "list_item_history"
ON CONFLICT DO NOTHING;
