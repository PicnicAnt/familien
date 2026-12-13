CREATE TABLE "store_offers" (
	"id" text PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"heading" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"quantity" text,
	"price_ore" integer NOT NULL,
	"image_url" text,
	"run_from" timestamp with time zone NOT NULL,
	"run_till" timestamp with time zone NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_syncs" (
	"store_id" text PRIMARY KEY NOT NULL,
	"synced_at" timestamp with time zone,
	"attempted_at" timestamp with time zone NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE INDEX "store_offers_store_id_idx" ON "store_offers" USING btree ("store_id");