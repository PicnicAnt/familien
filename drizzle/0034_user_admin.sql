ALTER TABLE "allowed_users" ADD COLUMN "is_admin" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE "allowed_users" SET "is_admin" = true WHERE "display_name" IN ('Martin', 'Emilie');
