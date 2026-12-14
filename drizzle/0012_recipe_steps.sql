ALTER TABLE "meal_plan_days" ADD COLUMN "recipe_steps" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "meal_plan_days" ADD COLUMN "recipe_servings" text;