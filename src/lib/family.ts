import "server-only";
import { asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/session";

export async function getFamilyMembers() {
  await requireUser();
  return db.select().from(schema.familyMembers).orderBy(asc(schema.familyMembers.sortOrder));
}
