-- Ingredients were plain strings; they become {name, offer, onList} objects.
-- Old offers weren't tied to an ingredient, so converted ingredients have no offer.
UPDATE "meal_plan_days" SET "ingredients" = (
  SELECT coalesce(
    jsonb_agg(jsonb_build_object('name', "name", 'offer', null, 'onList', "added_to_list_at" IS NOT NULL)),
    '[]'::jsonb
  )
  FROM jsonb_array_elements_text("ingredients") AS "name"
)
WHERE jsonb_typeof("ingredients") = 'array' AND jsonb_typeof("ingredients"->0) = 'string';
--> statement-breakpoint
ALTER TABLE "meal_plan_days" DROP COLUMN "offers";--> statement-breakpoint
ALTER TABLE "meal_plan_days" DROP COLUMN "added_to_list_at";
