import { PGlite } from "@electric-sql/pglite";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const PGLITE_PREFIX = "pglite:";

/**
 * Creates a Drizzle client from a connection string.
 *
 * - A localhost URL is the local development database (`npm run db:server`), via node-postgres.
 * - `pglite:<dir>` opens an embedded Postgres (PGlite) in this process. Only one process can
 *   use the folder, and stopping the process mid-write can corrupt it: prefer db:server.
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
  if (isLocalUrl(databaseUrl)) {
    return drizzlePg(new Pool({ connectionString: databaseUrl, max: 4 }), { schema }) as unknown as Db;
  }
  return drizzleNeon(neon(databaseUrl), { schema }) as unknown as Db;
}

function isLocalUrl(databaseUrl: string): boolean {
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(databaseUrl).hostname);
  } catch {
    return false;
  }
}

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. See .env.example.");
  }
  return url;
}
