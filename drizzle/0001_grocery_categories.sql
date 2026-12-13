CREATE TABLE "grocery_categories" (
	"key" text PRIMARY KEY NOT NULL,
	"section" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
