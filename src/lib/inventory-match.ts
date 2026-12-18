/** A name as words to compare: lower case, letters and digits only. */
function words(text: string): string[] {
  return text
    .toLocaleLowerCase("da-DK")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** The same word, or the same word in singular and plural ("tomat", "tomater"; "æble", "æbler"). */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 3 && long.startsWith(short) && long.length - short.length <= 2;
}

/**
 * Whether an ingredient is something the family has, by its name and the inventory list's items:
 * the same name ("Løg" and "løg"), singular or plural, or an item that is the ingredient's last
 * word ("Hvidløg" has "2 fed hvidløg"). Whole words only, so "Smør" is not "Jordnøddesmør".
 */
export function haveIngredient(name: string, inventory: string[][]): boolean {
  const ingredient = words(name);
  if (ingredient.length === 0) return false;
  const last = ingredient[ingredient.length - 1];
  return inventory.some((item) => {
    if (item.length === 0) return false;
    if (item.length === ingredient.length && item.every((word, index) => sameWord(word, ingredient[index]))) return true;
    return item.length === 1 && sameWord(item[0], last);
  });
}

/** The inventory list's items, made ready for haveIngredient. */
export function inventoryWords(items: string[]): string[][] {
  return items.map(words).filter((item) => item.length > 0);
}
