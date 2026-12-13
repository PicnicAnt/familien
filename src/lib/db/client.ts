import { PGlite } from "@electric-sql/pglite";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const PGLITE_PREFIX = "pglite:";

/**
 * Creates a Drizzle client from a connection string.
 *
 * - `pglite:<dir>` uses an embedded Postgres (PGlite) stored in <dir>, for local development.
 * - Anything else is treated as a Neon connection string (production on Vercel).
 *
 * Moving to a self-hosted Postgres later only requires adding a branch here
 * (e.g. drizzle-orm/node-postgres).
 *
 * Note: the Neon HTTP driver does not support interactive transactions; avoid db.transaction().
 */
export function createDb(databaseUrl: string): Db {
  if (databaseUrl.startsWith(PGLITE_PREFIX)) {
    const dataDir = databaseUrl.slice(PGLITE_PREFIX.length);
    return drizzlePglite(new PGlite(dataDir), { schema }) as unknown as Db;
  }
  return drizzleNeon(neon(databaseUrl), { schema }) as unknown as Db;
}

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. See .env.example.");
  }
  return url;
}
