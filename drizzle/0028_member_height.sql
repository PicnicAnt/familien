ALTER TABLE "family_members" ADD COLUMN "height_cm" integer;--> statement-breakpoint
UPDATE "family_members" SET "height_cm" = 170 WHERE "name" = 'Emilie' AND "height_cm" IS NULL;--> statement-breakpoint
UPDATE "family_members" SET "height_cm" = 180 WHERE "name" = 'Martin' AND "height_cm" IS NULL;--> statement-breakpoint
UPDATE "family_members" SET "height_cm" = 160 WHERE "name" = 'Birka' AND "height_cm" IS NULL;--> statement-breakpoint
UPDATE "family_members" SET "height_cm" = 130 WHERE "name" = 'Erik' AND "height_cm" IS NULL;--> statement-breakpoint
UPDATE "family_members" SET "height_cm" = 110 WHERE "name" = 'Ronja' AND "height_cm" IS NULL;
