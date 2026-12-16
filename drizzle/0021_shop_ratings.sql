CREATE TABLE "shop_ratings" (
	"domain" text PRIMARY KEY NOT NULL,
	"rating" real NOT NULL,
	"reviews_url" text NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
