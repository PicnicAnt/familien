import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { recordAiUsage } from "@/lib/ai-usage";
import { getClaude } from "@/lib/claude";

const MODEL = "claude-haiku-5-5";

/** A change to a list asked for by voice: what goes on it, off it, gets ticked and is renamed. */
export type ListVoiceChange = {
  add: string[];
  remove: string[];
  done: string[];
  undone: string[];
  rename: { id: string; text: string }[];
};

const ChangeSchema = z.object({
  /** New items, one per thing ("2 l mælk"). */
  add: z.array(z.string()),
  /** Numbers of the items to take off the list. */
  remove: z.array(z.number().int()),
  /** Numbers of the items to tick off. */
  done: z.array(z.number().int()),
  /** Numbers of ticked-off items to put back. */
  undone: z.array(z.number().int()),
  /** Items whose text changes. */
  rename: z.array(z.object({ number: z.number().int(), text: z.string() })),
  /** One short Danish sentence on what will change, for the screen. */
  summary: z.string(),
});

const KINDS = {
  shopping: "en indkøbsliste",
  todo: "en huskeliste",
  wishlist: "en ønskeseddel",
  inventory: "en inventarliste over de madvarer, familien har derhjemme (hak af = brugt op)",
} as const;

export const PROMPT = `Du retter en liste i en dansk families app ud fra en besked, de har indtalt (talegenkendelse, så der kan være stavefejl og manglende tegnsætning).
Listens punkter har numre. Gør præcis det, de beder om:
- add: nye punkter, ét pr. ting, kort og med stort begyndelsesbogstav, fx "Mælk" eller "2 l mælk" (mængden med, når de siger den). "Køb mælk og to pakker smør" giver "Mælk" og "2 pakker smør".
- remove: numrene på punkter, der skal fjernes ("fjern bananerne", "slet det med tandlægen").
- done: numrene på punkter, der skal hakkes af ("jeg har købt brød", "sæt hak ved…").
- undone: numrene på afhakkede punkter, der skal tilbage på listen.
- rename: punkter, hvis tekst skal ændres ("det skal være laktosefri mælk", "gør det til 3 l mælk").
Find punkterne på betydning, ikke kun ord for ord ("bananerne" er punktet "Bananer"). Står et punkt, de vil tilføje, der allerede (ikke afhakket), så tilføj det ikke igen; er det afhakket, så sæt det under undone.
Er beskeden ikke en ændring af listen, så lav intet og forklar det kort i summary.
summary: én kort sætning om, hvad der ændres, fx "Tilføjer mælk og 2 pakker smør, og fjerner bananer."`;

/** What to change on a list, as asked in a spoken (or typed) message. Null when Claude can't answer. */
export async function planListChange(
  type: keyof typeof KINDS,
  items: { id: string; text: string; isDone: boolean }[],
  instruction: string,
): Promise<{ change: ListVoiceChange; summary: string } | null> {
  const numbered = items.map((item, index) => ({ number: index + 1, text: item.text, done: item.isDone }));
  const response = await getClaude().beta.messages.parse({
    model: MODEL,
    max_tokens: 3000,
    output_config: { effort: "low", format: betaZodOutputFormat(ChangeSchema) },
    system: PROMPT,
    messages: [
      {
        role: "user",
        content: `Det er ${KINDS[type]}. Punkterne nu (JSON):\n${JSON.stringify(numbered)}\n\nBeskeden: ${instruction}`,
      },
    ],
  });
  await recordAiUsage("voice-list", MODEL, response.usage);
  const planned = response.parsed_output;
  if (!planned) return null;

  const idOf = (number: number) => items[number - 1]?.id;
  const ids = (numbers: number[]) => [...new Set(numbers.map(idOf).filter((id): id is string => Boolean(id)))];
  const removed = new Set(ids(planned.remove));
  return {
    summary: planned.summary.trim().slice(0, 300),
    change: {
      add: planned.add.map((text) => text.trim().slice(0, 200)).filter(Boolean).slice(0, 50),
      remove: [...removed],
      done: ids(planned.done).filter((id) => !removed.has(id)),
      undone: ids(planned.undone).filter((id) => !removed.has(id)),
      rename: planned.rename
        .map((entry) => ({ id: idOf(entry.number), text: entry.text.trim().slice(0, 200) }))
        .filter((entry): entry is { id: string; text: string } => Boolean(entry.id && entry.text) && !removed.has(entry.id!)),
    },
  };
}
