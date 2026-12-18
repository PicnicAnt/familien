import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { recordAiUsage } from "@/lib/ai-usage";
import { getClaude } from "@/lib/claude";
import { MAX_ITEM_LENGTH } from "@/lib/list-types";

const MODEL = "claude-opus-5-5";
/** At most this many groceries are taken from one photo. */
const MAX_ITEMS = 60;

const GroceriesSchema = z.object({
  /** True when the photo shows food or groceries at all (a fridge, a cupboard, a shopping bag…). */
  showsGroceries: z.boolean(),
  /** One per kind of grocery, in Danish, e.g. "Mælk", "Æg", "Hakkede tomater". */
  items: z.array(z.string()),
});

export const SYSTEM_PROMPT = `Du ser et foto fra en dansk families køkken, fx et åbent køleskab, et skab, en fryser eller indkøbsposer på bordet.

Skriv de madvarer og køkkenvarer, du tydeligt kan se, ét punkt pr. slags vare:
- Brug almindelige danske varenavne med stort begyndelsesbogstav, som man ville skrive dem på en indkøbsliste: "Mælk", "Smør", "Æg", "Hakkede tomater", "Pasta", "Ris", "Løg". Ikke mærker eller pakningsstørrelser.
- Undtagelse: sodavand skrives med mærke og variant, når det kan læses på flasken eller dåsen (fx "Pepsi Max", "Coca-Cola", "Coca-Cola Zero", "Faxe Kondi"). Kan du ikke se, hvilken sodavand det er, så skriv "Sodavand".
- Flere af samme slags er ét punkt ("Æg", ikke "6 æg").
- Gæt ikke: tag kun varer med, du kan genkende. Udelad service, emballage uden synligt indhold og ting, der ikke er mad eller køkkenvarer.

showsGroceries: false, hvis billedet ikke viser madvarer. Så er items tom.`;

/**
 * Reads the groceries on a photo of a fridge, cupboard or bag (base64 JPEG), for the inventory
 * list. Returns an empty array when the photo shows none. Throws if Claude fails or declines.
 */
export async function readInventoryPhoto(jpegBase64: string): Promise<string[]> {
  const response = await getClaude().messages.parse({
    model: MODEL,
    max_tokens: 3000,
    output_config: { effort: "low", format: zodOutputFormat(GroceriesSchema) },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpegBase64 } },
          { type: "text", text: "Hvilke varer kan du se?" },
        ],
      },
    ],
  });
  await recordAiUsage("scan-inventory", MODEL, response.usage);

  if (response.stop_reason === "refusal") throw new Error("Claude declined to read the photo");
  const parsed = response.parsed_output;
  if (!parsed) throw new Error(`Claude returned no usable result (stop_reason: ${response.stop_reason})`);
  if (!parsed.showsGroceries) return [];

  const seen = new Set<string>();
  return parsed.items
    .map((text) => text.replace(/\s+/g, " ").trim().slice(0, MAX_ITEM_LENGTH))
    .filter((text) => {
      const key = text.toLocaleLowerCase("da-DK");
      if (!text || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_ITEMS);
}
