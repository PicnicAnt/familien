CREATE TABLE "recipes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dish" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"cooking_time" text DEFAULT 'normal' NOT NULL,
	"ingredients" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"recipe_url" text,
	"recipe_title" text,
	"recipe_steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"recipe_servings" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "recipes_dish_idx" ON "recipes" USING btree ("dish");