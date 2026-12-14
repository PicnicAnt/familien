ALTER TABLE "store_offers" ADD COLUMN "catalog_id" text;--> statement-breakpoint
ALTER TABLE "store_offers" ADD COLUMN "catalog_label" text;--> statement-breakpoint
-- Fetch all offers again on the next page load, so every offer gets its catalogue.
DELETE FROM "store_syncs";
