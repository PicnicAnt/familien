/**
 * Seeds the database with the family, default lists and the login allowlist.
 * Safe to run more than once: existing rows are left alone.
 *
 * Allowed users come from SEED_ALLOWED_USERS in .env.local (never committed), e.g.
 *   SEED_ALLOWED_USERS="Martin:martin@example.com,Emilie:emilie@example.com"
 *
 * Run: npm run db:seed
 */
import { config } from "dotenv";

import { createDb, getDatabaseUrl } from "../src/lib/db/client";
import { allowedUsers, familyMembers, todoLists } from "../src/lib/db/schema";

config({ path: [".env.local", ".env"], quiet: true });

const family = [
  { name: "Martin", role: "adult", color: "#2563eb", sortOrder: 0 },
  { name: "Emilie", role: "adult", color: "#db2777", sortOrder: 1 },
  { name: "Birka", role: "child", color: "#16a34a", sortOrder: 2 },
  { name: "Ronja", role: "child", color: "#ea580c", sortOrder: 3 },
  { name: "Erik", role: "child", color: "#7c3aed", sortOrder: 4 },
] as const;

const defaultLists = [
  { name: "Indkøb", type: "shopping", sortOrder: 0 },
  { name: "Huskeliste", type: "todo", sortOrder: 1 },
] as const;

function parseAllowedUsers(raw: string | undefined) {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [displayName, email] = entry.split(":").map((part) => part.trim());
      if (!displayName || !email || !email.includes("@")) {
        throw new Error(`Invalid SEED_ALLOWED_USERS entry: "${entry}" (expected Name:email)`);
      }
      return { displayName, email: email.toLowerCase() };
    });
}

async function main() {
  const db = createDb(getDatabaseUrl());
  const users = parseAllowedUsers(process.env.SEED_ALLOWED_USERS);
  if (users.length > 0) {
    await db.insert(allowedUsers).values(users).onConflictDoNothing({ target: allowedUsers.email });
    console.log(`Allowed users: ${users.map((u) => u.displayName).join(", ")}`);
  } else {
    console.warn("SEED_ALLOWED_USERS is empty: nobody will be able to log in with Google.");
  }

  if ((await db.select().from(familyMembers).limit(1)).length === 0) {
    await db.insert(familyMembers).values([...family]);
    console.log("Family members seeded.");
  }

  if ((await db.select().from(todoLists).limit(1)).length === 0) {
    await db.insert(todoLists).values([...defaultLists]);
    console.log("Default lists seeded.");
  }

  console.log("Seed complete.");
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
