ALTER TABLE "todo_items" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "todo_items" ADD CONSTRAINT "todo_items_parent_id_todo_items_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."todo_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "todo_items_parent_id_idx" ON "todo_items" USING btree ("parent_id");