import "server-only";
import { createDb, getDatabaseUrl, type Db } from "./client";

// Reuse one client across hot reloads in development. PGlite in particular
// holds a lock on its data directory, so a second instance would fail.
const globalForDb = globalThis as unknown as { familienDb?: Db };

export const db: Db = globalForDb.familienDb ?? createDb(getDatabaseUrl());

if (process.env.NODE_ENV !== "production") {
  globalForDb.familienDb = db;
}

export * as schema from "./schema";
