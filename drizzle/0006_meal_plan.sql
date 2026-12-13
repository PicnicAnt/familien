CREATE TABLE "meal_plan_days" (
	"date" date PRIMARY KEY NOT NULL,
	"dish" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"cooking_time" text DEFAULT 'normal' NOT NULL,
	"absent_member_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"offers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ingredients" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"added_to_list_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
