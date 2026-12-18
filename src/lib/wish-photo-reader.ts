import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { getClaude } from "@/lib/claude";
import { MAX_ITEM_LENGTH, parseLink } from "@/lib/list-types";
import { recordAiUsage } from "@/lib/ai-usage";

const MODEL = "claude-opus-5-5";
/** At most this many wishes are taken from one photo. */
const MAX_WISHES = 50;

const WishesSchema = z.object({
  /** True when the photo shows a list of wishes (or things someone wants) at all. */
  isWishList: z.boolean(),
  wishes: z.array(
    z.object({
      /** The wish as written, spelling fixed, e.g. "LEGO Friends hestestald". */
      text: z.string(),
      /** A web address written next to it, or null. */
      link: z.string().nullable(),
    }),
  ),
});

export const SYSTEM_PROMPT = `Du læser et foto af en ønskeseddel fra en dansk familie, fx et barns håndskrevne ønskeseddel, en udskrift eller en skærm.

Skriv hvert ønske af, som det står, ét ønske pr. punkt i samme rækkefølge som på sedlen:
- Ret tydelige stavefejl (fx "leggo" bliver "LEGO"), men bevar ønsket, som barnet mente det. Opfind ikke ønsker, og gæt ikke ord, du ikke kan læse.
- Medtag mærke, model, størrelse eller farve, hvis det står der (fx "Cykel, 20 tommer, blå").
- Udelad overskrifter, navne, hilsner ("Kære julemand"), datoer og tegninger.
- link: en webadresse, der står ved ønsket, skrevet nøjagtigt af. Ellers null.

isWishList: false, hvis billedet ikke viser en ønskeseddel eller en liste over ting, nogen ønsker sig. Så er wishes tom.`;

export type ReadWish = { text: string; link: string | null };

/**
 * Reads the wishes on a photo of a wish list (base64 JPEG). Returns an empty array when the
 * photo shows no wishes. Throws if Claude fails or declines.
 */
export async function readWishPhoto(jpegBase64: string): Promise<ReadWish[]> {
  const response = await getClaude().messages.parse({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "low", format: zodOutputFormat(WishesSchema) },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: "image/jpeg",
              data: jpegBase64,
            },
          },
          { type: "text", text: "Hvilke ønsker står på sedlen?" },
        ],
      },
    ],
  });
  await recordAiUsage("scan-wishes", MODEL, response.usage);

  if (response.stop_reason === "refusal")
    throw new Error("Claude declined to read the photo");
  const parsed = response.parsed_output;
  if (!parsed)
    throw new Error(
      `Claude returned no usable result (stop_reason: ${response.stop_reason})`,
    );
  if (!parsed.isWishList) return [];

  return parsed.wishes
    .map((wish) => ({
      text: wish.text.replace(/\s+/g, " ").trim().slice(0, MAX_ITEM_LENGTH),
      // Only a real http(s) address counts.
      link: wish.link ? parseLink(wish.link) : null,
    }))
    .filter((wish) => wish.text.length > 0)
    .slice(0, MAX_WISHES);
}
