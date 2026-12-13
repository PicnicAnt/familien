CREATE TABLE "offer_matches" (
	"key" text PRIMARY KEY NOT NULL,
	"offer_ids" jsonb NOT NULL,
	"matched_at" timestamp with time zone NOT NULL
);
