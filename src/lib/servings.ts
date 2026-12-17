/**
 * Servings and amounts: how many a recipe is for ("4 personer"), and its amounts scaled to
 * another number of people ("400 g" for 4 → "600 g" for 6).
 */

const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };

// "2", "1,5", "1.5", "1½", "½", "1/2", each optionally a range "4-5" / "4–5".
const NUMBER = String.raw`(?:\d+\/\d+|\d+(?:[.,]\d+)?(?:\s?[½¼¾⅓⅔])?|[½¼¾⅓⅔])`;
const LEADING = new RegExp(String.raw`^(${NUMBER})(?:\s?[-–]\s?(${NUMBER}))?`);

function parseNumber(text: string): number | null {
  const trimmed = text.replace(/\s/g, "");
  const fraction = /^(\d+)\/(\d+)$/.exec(trimmed);
  if (fraction) return Number(fraction[2]) ? Number(fraction[1]) / Number(fraction[2]) : null;
  const glyph = trimmed.slice(-1);
  if (glyph in FRACTIONS) {
    const whole = trimmed.slice(0, -1);
    return (whole ? Number(whole) : 0) + FRACTIONS[glyph];
  }
  const value = Number(trimmed.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

/**
 * A Danish amount as a cook would weigh it: to the nearest 10 from 200 (438 → 440), the nearest
 * 5 from 50 (63 → 65), whole numbers from 10, else halves and quarters ("1½", "¾").
 */
export function formatAmount(value: number): string {
  if (value >= 200) return String(Math.round(value / 10) * 10);
  if (value >= 50) return String(Math.round(value / 5) * 5);
  if (value >= 10) return String(Math.round(value));
  const quarters = Math.round(value * 4);
  if (quarters === 0) return "¼";
  const whole = Math.floor(quarters / 4);
  const rest = ["", "¼", "½", "¾"][quarters % 4];
  return whole === 0 ? rest : `${whole}${rest}`;
}

/** How many a recipe is for: the first number in "4 personer" or "4-6 personer". */
export function parseServings(servings: string | null | undefined): number | null {
  if (!servings) return null;
  const match = /\d+/.exec(servings);
  const value = match ? Number(match[0]) : 0;
  return value > 0 && value <= 100 ? value : null;
}

/** An amount for `factor` times as many: "400 g" × 1.5 → "600 g"; text without a number stays. */
export function scaleAmount(amount: string, factor: number): string {
  if (factor === 1) return amount;
  const match = LEADING.exec(amount.trim());
  if (!match) return amount;
  const low = parseNumber(match[1]);
  const high = match[2] ? parseNumber(match[2]) : null;
  if (low === null) return amount;
  const scaled =
    high === null ? formatAmount(low * factor) : `${formatAmount(low * factor)}-${formatAmount(high * factor)}`;
  return scaled + amount.trim().slice(match[0].length);
}

/** "4 personer" told for another number: "6 personer". */
export function servingsLabel(count: number): string {
  return count === 1 ? "1 person" : `${count} personer`;
}
