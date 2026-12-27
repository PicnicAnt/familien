import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getClaude } from "@/lib/claude";
import { db, schema } from "@/lib/db";
import {
  categoryKey,
  GROCERY_SECTION_LABELS,
  GROCERY_SECTIONS,
  type GrocerySection,
} from "@/lib/grocery-sections";
import { itemKey } from "@/lib/item-amount";
import { recordAiUsage } from "@/lib/ai-usage";

const { groceryCategories } = schema;

const MODEL = "claude-haiku-5-5";

const ClassificationSchema = z.object({
  items: z.array(
    z.object({
      index: z.number().int(),
      section: z.enum(GROCERY_SECTIONS),
      emoji: z.string(),
    }),
  ),
});

export const SYSTEM_PROMPT = `Du sorterer en dansk families indkøbsliste efter afdeling i et almindeligt dansk supermarked (fx Netto, Rema 1000, Føtex).

Afdelinger:
${GROCERY_SECTIONS.map((section) => `- ${section}: ${GROCERY_SECTION_LABELS[section]}`).join("\n")}

Varerne er skrevet i fritekst og kan have stavefejl, mængder ("2 l mælk") eller mærker ("Arla minimælk"). Vælg den afdeling, hvor varen typisk står i butikken. Brug kun "other", hvis varen ikke hører hjemme i nogen af de andre. Giv hver vare præcis ét svar med samme index, som den har i listen.

Giv også hver vare én emoji, der passer til den (fx 🍌 for bananer, 🥛 for mælk, 🧻 for toiletpapir). Krydderier og krydderurter, der er tørrede (fx spidskommen, paprika, karry, oregano, kanel), får 🧂. Findes der ingen emoji, der passer godt, så giv en tom streng i stedet for at gætte.`;

/** What we know about one item text. */
export type ItemInfo = { section: GrocerySection; emoji: string };

/** Keeps only a single emoji; anything else (text, several emojis) becomes "". */
function cleanEmoji(value: string): string {
  const trimmed = value.trim();
  const segments = [...new Intl.Segmenter("da", { granularity: "grapheme" }).segment(trimmed)];
  return segments.length === 1 && /\p{Extended_Pictographic}/u.test(trimmed) ? trimmed : "";
}

/** Asks Claude for the section and emoji of each text. Throws if the request fails or is refused. */
async function classifyWithClaude(texts: string[]): Promise<Map<string, ItemInfo>> {
  const list = texts.map((text, index) => `${index}: ${text}`).join("\n");

  const response = await getClaude().messages.parse({
    model: MODEL,
    max_tokens: 8000,
    // A simple classification: low effort keeps it fast and cheap.
    output_config: { effort: "low", format: zodOutputFormat(ClassificationSchema) },
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: `Varer:\n${list}` }],
  });
  await recordAiUsage("sort-items", MODEL, response.usage);

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined to classify the items");
  }
  if (!response.parsed_output) {
    throw new Error(`Claude returned no usable result (stop_reason: ${response.stop_reason})`);
  }

  const result = new Map<string, ItemInfo>();
  for (const { index, section, emoji } of response.parsed_output.items) {
    const text = texts[index];
    if (text !== undefined) result.set(categoryKey(text), { section, emoji: cleanEmoji(emoji) });
  }
  return result;
}

function isSection(value: string): value is GrocerySection {
  return (GROCERY_SECTIONS as readonly string[]).includes(value);
}

/** Cached info for the given texts, keyed by itemKey(text). Never calls Claude. */
export async function getCachedInfo(texts: string[]): Promise<Map<string, Partial<ItemInfo>>> {
  const keys = [...new Set(texts.map(itemKey).filter(Boolean))];
  const info = new Map<string, Partial<ItemInfo>>();
  if (keys.length === 0) return info;

  const rows = await db
    .select({
      key: groceryCategories.key,
      section: groceryCategories.section,
      emoji: groceryCategories.emoji,
    })
    .from(groceryCategories)
    .where(inArray(groceryCategories.key, keys));
  for (const row of rows) {
    info.set(row.key, {
      section: isSection(row.section) ? row.section : undefined,
      // null means "not asked yet" (cached before emojis existed).
      emoji: row.emoji ?? undefined,
    });
  }
  return info;
}

/**
 * Returns the store section and emoji for each item text, keyed by itemKey(text).
 * Known texts come from the database; only new ones are sent to Claude, and the answers are saved.
 */
export async function getItemInfo(texts: string[]): Promise<Map<string, ItemInfo>> {
  const cached = await getCachedInfo(texts);
  const result = new Map<string, ItemInfo>();
  const unknown: string[] = [];
  for (const key of new Set(texts.map(itemKey).filter(Boolean))) {
    const info = cached.get(key);
    if (info?.section !== undefined && info.emoji !== undefined) {
      result.set(key, { section: info.section, emoji: info.emoji });
    } else {
      unknown.push(key);
    }
  }
  if (unknown.length === 0) return result;

  const classified = await classifyWithClaude(unknown);
  // Asked again only for its section: the emoji the family knows it by stays.
  for (const [key, info] of classified) info.emoji = cached.get(key)?.emoji || info.emoji;
  const rows = [...classified].map(([key, info]) => ({ key, ...info }));
  if (rows.length > 0) {
    await db
      .insert(groceryCategories)
      .values(rows)
      .onConflictDoUpdate({
        target: groceryCategories.key,
        set: { section: sql`excluded.section`, emoji: sql`excluded.emoji`, updatedAt: sql`now()` },
      });
  }
  for (const [key, info] of classified) result.set(key, info);
  return result;
}
