ALTER TABLE "recipes" ADD COLUMN "replaceable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Saved recipes no longer name old offers: the sentences about them are left out.
UPDATE "recipes" SET "description" = coalesce((
  SELECT string_agg(s, ' ' ORDER BY n)
  FROM regexp_split_to_table("description", '(?<=[.!?])\s+(?=[A-ZÆØÅ])') WITH ORDINALITY AS parts(s, n)
  WHERE s !~* 'tilbud'
), '') WHERE "description" ~* 'tilbud';--> statement-breakpoint
-- Days whose saved recipe was deleted open their own copy instead of a page that is gone.
UPDATE "meal_plan_days" SET "recipe_url" = '/meals/' || to_char("date", 'YYYY-MM-DD') || '/cook'
WHERE "recipe_url" LIKE '/recipes/%' AND NOT EXISTS (
  SELECT 1 FROM "recipes" WHERE '/recipes/' || "recipes"."id"::text = "meal_plan_days"."recipe_url"
);
