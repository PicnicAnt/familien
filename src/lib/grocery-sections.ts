/**
 * Store sections in the order you walk through a typical Danish supermarket.
 * Auto-sort puts shopping items in this order. Reorder the array to match your store.
 * Narrow enough that things from the same shelf end up together: within a section the items keep
 * the order they had. Items saved under a section that is no longer here are sorted anew.
 */
export const GROCERY_SECTIONS = [
  "produce",
  "bakery",
  "meat_fish",
  "cold_cuts",
  "cheese",
  "dairy",
  "eggs",
  "pasta_rice",
  "canned",
  "condiments",
  "spices_oil",
  "baking",
  "breakfast",
  "coffee_tea",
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
  meat_fish: "Kød, fisk og fjerkræ (også bacon og pølser)",
  cold_cuts: "Pålæg (skinke, spegepølse, leverpostej, pålægssalater)",
  cheese: "Ost (alle slags, også revet ost og mozzarella)",
  dairy: "Mejeri (mælk, fløde, smør, yoghurt, creme fraiche)",
  eggs: "Æg",
  pasta_rice: "Pasta, ris, nudler, couscous og tørrede bønner og linser",
  canned: "Konserves (hakkede og flåede tomater, tomatpuré, bønner, majs og tun på dåse, kokosmælk)",
  condiments: "Dressing og smagsgivere (mayonnaise, remoulade, ketchup, sennep, dressing, sylt, oliven, soja, pesto)",
  spices_oil: "Krydderier, bouillon, olie og eddike",
  baking: "Bagning (mel, sukker, stivelse, gær, bagepulver, kakao, rosiner, nødder, marcipan)",
  breakfast: "Morgenmad (havregryn, müsli, cornflakes, marmelade, honning, pålægschokolade)",
  coffee_tea: "Kaffe og te",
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
