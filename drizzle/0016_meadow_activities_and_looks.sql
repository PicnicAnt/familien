ALTER TABLE "family_members" ADD COLUMN "activities" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "family_members" ADD COLUMN "looks" text[] DEFAULT '{}' NOT NULL;