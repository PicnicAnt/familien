import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import {
  categoryKey,
  GROCERY_SECTION_LABELS,
  GROCERY_SECTIONS,
  type GrocerySection,
} from "@/lib/grocery-sections";

const { groceryCategories } = schema;

const MODEL = "claude-haiku-5-5";

const ClassificationSchema = z.object({
  items: z.array(
    z.object({
      index: z.number().int(),
      section: z.enum(GROCERY_SECTIONS),
    }),
  ),
});

const SYSTEM_PROMPT = `Du sorterer en dansk families indkøbsliste efter afdeling i et almindeligt dansk supermarked (fx Netto, Rema 1000, Føtex).

Afdelinger:
${GROCERY_SECTIONS.map((section) => `- ${section}: ${GROCERY_SECTION_LABELS[section]}`).join("\n")}

Varerne er skrevet i fritekst og kan have stavefejl, mængder ("2 l mælk") eller mærker ("Arla minimælk"). Vælg den afdeling, hvor varen typisk står i butikken. Brug kun "other", hvis varen ikke hører hjemme i nogen af de andre. Giv hver vare præcis ét svar med samme index, som den har i listen.`;

let client: Anthropic | undefined;

function getClient(): Anthropic {
  // Reads ANTHROPIC_API_KEY from the environment.
  client ??= new Anthropic();
  return client;
}

/** Asks Claude for the section of each text. Throws if the request fails or is refused. */
async function classifyWithClaude(texts: string[]): Promise<Map<string, GrocerySection>> {
  const list = texts.map((text, index) => `${index}: ${text}`).join("\n");

  const response = await getClient().messages.parse({
    model: MODEL,
    max_tokens: 8000,
    // A simple classification: low effort keeps it fast and cheap.
    output_config: { effort: "low", format: zodOutputFormat(ClassificationSchema) },
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: `Varer:\n${list}` }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined to classify the items");
  }
  if (!response.parsed_output) {
    throw new Error(`Claude returned no usable result (stop_reason: ${response.stop_reason})`);
  }

  const result = new Map<string, GrocerySection>();
  for (const { index, section } of response.parsed_output.items) {
    const text = texts[index];
    if (text !== undefined) result.set(categoryKey(text), section);
  }
  return result;
}

/**
 * Returns the store section for each item text, keyed by categoryKey(text).
 * Known texts come from the database; only new ones are sent to Claude, and the answers are saved.
 */
export async function getSections(texts: string[]): Promise<Map<string, GrocerySection>> {
  const keys = [...new Set(texts.map(categoryKey).filter(Boolean))];
  const sections = new Map<string, GrocerySection>();
  if (keys.length === 0) return sections;

  const known = await db
    .select({ key: groceryCategories.key, section: groceryCategories.section })
    .from(groceryCategories)
    .where(inArray(groceryCategories.key, keys));
  for (const row of known) {
    if ((GROCERY_SECTIONS as readonly string[]).includes(row.section)) {
      sections.set(row.key, row.section as GrocerySection);
    }
  }

  const unknown = keys.filter((key) => !sections.has(key));
  if (unknown.length === 0) return sections;

  const classified = await classifyWithClaude(unknown);
  const rows = [...classified].map(([key, section]) => ({ key, section }));
  if (rows.length > 0) {
    await db
      .insert(groceryCategories)
      .values(rows)
      .onConflictDoUpdate({
        target: groceryCategories.key,
        set: { section: sql`excluded.section`, updatedAt: sql`now()` },
      });
  }
  for (const [key, section] of classified) sections.set(key, section);
  return sections;
}
