/**
 * Store sections in the order you walk through a typical Danish supermarket.
 * Auto-sort puts shopping items in this order. Reorder the array to match your store.
 */
export const GROCERY_SECTIONS = [
  "produce",
  "bakery",
  "meat_fish",
  "dairy_chilled",
  "pantry",
  "snacks_sweets",
  "drinks",
  "frozen",
  "household",
  "other",
] as const;

export type GrocerySection = (typeof GROCERY_SECTIONS)[number];

/** Danish names, used in the prompt to Claude and available for the UI. */
export const GROCERY_SECTION_LABELS: Record<GrocerySection, string> = {
  produce: "Frugt og grønt",
  bakery: "Brød og bageri",
  meat_fish: "Kød, fisk og fjerkræ",
  dairy_chilled: "Mejeri, æg, ost og pålæg (køl)",
  pantry: "Kolonial (pasta, ris, mel, konserves, krydderier, morgenmad, kaffe, te)",
  snacks_sweets: "Snacks, chips og slik",
  drinks: "Drikkevarer (vand, sodavand, juice, øl, vin)",
  frozen: "Frost",
  household: "Husholdning og personlig pleje (rengøring, papir, hygiejne, baby)",
  other: "Andet",
};

export function sectionRank(section: GrocerySection | undefined): number {
  const index = section ? GROCERY_SECTIONS.indexOf(section) : -1;
  return index === -1 ? GROCERY_SECTIONS.length : index;
}

/** The key used to cache a category for an item text. */
export function categoryKey(text: string): string {
  return text.trim().toLocaleLowerCase("da-DK").replace(/\s+/g, " ");
}
