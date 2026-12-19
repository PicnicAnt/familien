/** Shapes and constants for the meal plan, shared by server and client. */

export const COOKING_TIMES = ["quick", "normal", "long", "none"] as const;
export type CookingTime = (typeof COOKING_TIMES)[number];
/** The icon (from list-icons) shown with each cooking time in its dropdown. */
export const COOKING_TIME_ICON: Record<CookingTime, string> = { quick: "bolt", normal: "pan", long: "pot", none: "takeaway" };

/** How many minutes each cooking time allows (none = no cooking that day). */
export const COOKING_MINUTES: Record<CookingTime, number | null> = {
  quick: 20,
  normal: 45,
  long: 120,
  none: null,
};

export type MealOffer = {
  storeId: string;
  heading: string;
  quantity: string | null;
  priceOre: number;
};

/** Something to buy for a dish, with the offer it can be bought on (if any). */
export type MealIngredient = {
  name: string;
  /** How much the recipe uses, e.g. "500 g" (only for ingredients read from a recipe). */
  amount?: string | null;
  /** As on the shopping list, e.g. "🥕". Missing on days saved before emojis; null when there is none. */
  emoji?: string | null;
  offer: MealOffer | null;
  /** Already put on the shopping list from this day. */
  onList: boolean;
};

export type MealDayDto = {
  /** "YYYY-MM-DD" */
  date: string;
  dish: string;
  description: string;
  cookingTime: CookingTime;
  /** Family members who are not home for dinner. Empty = everyone is home. */
  absentMemberIds: string[];
  ingredients: MealIngredient[];
  recipe: MealRecipe | null;
};

/** A recipe found on the web, with its method so it can be read in the app. */
export type MealRecipe = {
  url: string;
  title: string;
  /** The method, step by step. Empty for recipes found before steps were read. */
  steps: string[];
  /** e.g. "4 personer", or null. */
  servings: string | null;
};

/** A recipe the family wrote in the app links to its own page there, not to a website. */
export const isOwnRecipe = (url: string) => url.startsWith("/");

/** How many days the planner shows, starting today. */
export const PLAN_DAYS = 7;

export function emptyDay(date: string): MealDayDto {
  return {
    date,
    dish: "",
    description: "",
    cookingTime: "normal",
    absentMemberIds: [],
    ingredients: [],
    recipe: null,
  };
}
