import "server-only";
import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { cacheTag } from "next/cache";
import { TAGS } from "@/lib/cache-tags";

/** Cached: callers check the login first. */
export async function getFamilyMembers() {
  "use cache";
  cacheTag(TAGS.family);
  return db.select().from(schema.familyMembers).orderBy(asc(schema.familyMembers.sortOrder));
}
