import "server-only";
import { updateTag } from "next/cache";

/**
 * Tags on the family's cached data ("use cache" in src/lib/lists.ts, family.ts, meals.ts,
 * offers.ts and recipes.ts). Every server action that changes something clears its tag, so the next
 * page shows the change.
 *
 * The cached functions don't check the login themselves (a cached scope can't read
 * cookies): pages call requireUser() first.
 */
export const TAGS = {
  lists: "lists",
  family: "family",
  meals: "meals",
  offers: "offers",
  recipes: "recipes",
} as const;

/** Clears cached data after a change. Only callable from a server action. */
export function changed(...tags: (keyof typeof TAGS)[]): void {
  for (const tag of tags) updateTag(TAGS[tag]);
}
