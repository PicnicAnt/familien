/** Shapes and constants for the meal plan, shared by server and client. */

export const COOKING_TIMES = ["quick", "normal", "long", "none"] as const;
export type CookingTime = (typeof COOKING_TIMES)[number];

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

export type MealDayDto = {
  /** "YYYY-MM-DD" */
  date: string;
  dish: string;
  description: string;
  cookingTime: CookingTime;
  /** Family members who are not home for dinner. Empty = everyone is home. */
  absentMemberIds: string[];
  offers: MealOffer[];
  ingredients: string[];
  addedToList: boolean;
};

/** How many days the planner shows, starting today. */
export const PLAN_DAYS = 7;

export function emptyDay(date: string): MealDayDto {
  return {
    date,
    dish: "",
    description: "",
    cookingTime: "normal",
    absentMemberIds: [],
    offers: [],
    ingredients: [],
    addedToList: false,
  };
}
