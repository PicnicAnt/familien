ALTER TYPE "public"."list_type" ADD VALUE 'plan';--> statement-breakpoint
ALTER TABLE "todo_items" ADD COLUMN "time" text;--> statement-breakpoint
ALTER TABLE "todo_items" ADD COLUMN "responsible" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "todo_items" ADD COLUMN "shopping_item_id" uuid;--> statement-breakpoint
ALTER TABLE "todo_lists" ADD COLUMN "event_date" date;--> statement-breakpoint
ALTER TABLE "todo_items" ADD CONSTRAINT "todo_items_shopping_item_id_todo_items_id_fk" FOREIGN KEY ("shopping_item_id") REFERENCES "public"."todo_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "todo_items_shopping_item_id_idx" ON "todo_items" USING btree ("shopping_item_id");