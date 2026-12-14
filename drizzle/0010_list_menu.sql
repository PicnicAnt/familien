ALTER TABLE "todo_lists" ADD COLUMN "show_in_menu" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "todo_lists" ADD COLUMN "icon" text DEFAULT 'list' NOT NULL;--> statement-breakpoint
-- Icons by type, and the menu starts with the first shopping list (the one it showed before).
UPDATE "todo_lists" SET "icon" = CASE WHEN "type" = 'shopping' THEN 'basket' ELSE 'check' END;--> statement-breakpoint
UPDATE "todo_lists" SET "show_in_menu" = true WHERE "id" = (SELECT "id" FROM "todo_lists" WHERE "type" = 'shopping' ORDER BY "sort_order", "name" LIMIT 1);
