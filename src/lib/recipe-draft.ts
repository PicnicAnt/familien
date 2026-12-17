import { z } from "zod";

/** A recipe as the create/edit form has it. */
export const RecipeDraftSchema = z.object({
  /** Empty while a new recipe is still being dictated; saving needs it. */
  dish: z.string().trim().max(200),
  description: z.string().trim().max(1000),
  cookingTime: z.enum(["quick", "normal", "long"]),
  /** How many people, or null when unknown. */
  servings: z.number().int().min(1).max(100).nullable(),
  ingredients: z
    .array(
      z.object({
        name: z.string().trim().max(120),
        amount: z.string().trim().max(60).nullable(),
        emoji: z.string().max(16).nullable(),
      }),
    )
    .max(60),
  steps: z.array(z.string().trim().max(1000)).max(40),
});

export type RecipeDraft = z.infer<typeof RecipeDraftSchema>;

/** What a change by voice in Lav mad may touch: the dish's name and description stay. */
export const CookingChangeSchema = RecipeDraftSchema.pick({ servings: true, ingredients: true, steps: true });
export type CookingChange = z.infer<typeof CookingChangeSchema>;

export function servingsText(servings: number | null): string | null {
  return servings ? (servings === 1 ? "1 person" : `${servings} personer`) : null;
}
