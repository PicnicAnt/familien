import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { recordAiUsage } from "@/lib/ai-usage";
import { getClaude } from "@/lib/claude";
import { MAX_ITEM_LENGTH, MAX_NOTE_LENGTH } from "@/lib/list-types";
import { cleanName, MAX_RESPONSIBLE } from "@/lib/plans";

const MODEL = "claude-opus-5-5";
/** At most this many points are taken from one photo. */
const MAX_POINTS = 60;

const PlanSchema = z.object({
  /** True when the photo shows a plan, a programme or a list of things to do at all. */
  isPlan: z.boolean(),
  /** The day the plan is about ("2026-12-31"), when it is written there; else null. */
  date: z.string().nullable(),
  points: z.array(
    z.object({
      /** What happens or is to be done, without its time and names. */
      text: z.string(),
      /** "18:00" when a time is written at it, else null. */
      time: z.string().nullable(),
      /** An extra explanation written at it, else null. */
      note: z.string().nullable(),
      /** The names written at it. */
      responsible: z.array(z.string()),
      /** Ticked off or crossed out on the paper. */
      done: z.boolean(),
    }),
  ),
});

export const SYSTEM_PROMPT = `Du læser et foto af en plan for en begivenhed (fx nytår eller en fødselsdag) fra en dansk familie, oftest håndskrevet på papir: et program med tidspunkter, opgaver, indkøb og hvem der gør hvad.

Skriv hvert punkt af i samme rækkefølge som på papiret:
- text: hvad der sker eller skal gøres, med stort begyndelsesbogstav og uden tidspunkt og navne. Ret tydelige stavefejl. Står punktet under en overskrift som "Indkøb" eller "Køb", så skriv det som "Køb …" (fx "Køb bordbomber").
- time: tidspunktet som TT:MM med 24 timer, hvis det står ved punktet ("kl. 18" bliver "18:00", "halv 7" om aftenen bliver "18:30"). Midnat er "00:00". Ved et tidsrum bruges starten. Ellers null.
- note: en ekstra forklaring, der står ved punktet, fx i parentes eller på linjen under ("Middag (husk den vegetariske til Ida)" bliver text "Middag" og note "Husk den vegetariske til Ida"). Gentag ikke tekst, tidspunkt eller ansvarlige. Ellers null.
- responsible: navnene på dem, der står ved punktet. Brug stavemåden fra de kendte navne, når det tydeligt er samme person, også ved forkortelser og forbogstaver, der kun passer på én. Andre navne skrives, som de står. Står et navn som overskrift over flere punkter, gælder det dem alle. "Alle" er ikke et navn. Står der ingen, er listen tom.
- done: true, hvis punktet er krydset af eller streget over.
- Udelad overskrifter, tegninger og gæstelister. Opfind ikke punkter, og gæt ikke ord, du ikke kan læse.

date: planens dag som ÅÅÅÅ-MM-DD, hvis den står der ("nytårsaften" er 31. december). Mangler årstallet, så brug næste gang dagen kommer. Ellers null.
isPlan: false, hvis billedet ikke viser en plan, et program eller en liste over opgaver. Så er points tom.`;

export type ReadPoint = { text: string; time: string | null; note: string | null; responsible: string[]; done: boolean };

/**
 * Reads a plan on a photo (base64 JPEG): its points and, when written, its day. No points when the
 * photo shows no plan. Throws if Claude fails or declines.
 */
export async function readPlanPhoto(
  jpegBase64: string,
  { names, today }: { names: string[]; today: string },
): Promise<{ date: string | null; points: ReadPoint[] }> {
  const response = await getClaude().messages.parse({
    model: MODEL,
    max_tokens: 6000,
    output_config: { effort: "low", format: zodOutputFormat(PlanSchema) },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpegBase64 } },
          { type: "text", text: `I dag er det ${today}. Kendte navne: ${JSON.stringify(names)}.\nHvad står der på planen?` },
        ],
      },
    ],
  });
  await recordAiUsage("scan-plan", MODEL, response.usage);

  if (response.stop_reason === "refusal") throw new Error("Claude declined to read the photo");
  const parsed = response.parsed_output;
  if (!parsed) throw new Error(`Claude returned no usable result (stop_reason: ${response.stop_reason})`);
  if (!parsed.isPlan) return { date: null, points: [] };

  return {
    date: z.iso.date().safeParse(parsed.date).data ?? null,
    points: parsed.points
      .map((point) => {
        const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(point.time ?? "") ? point.time : null;
        return {
          text: point.text.replace(/\s+/g, " ").trim().slice(0, MAX_ITEM_LENGTH),
          time,
          note: point.note?.trim().slice(0, MAX_NOTE_LENGTH) || null,
          responsible: [...new Set(point.responsible.map(cleanName).filter(Boolean))].slice(0, MAX_RESPONSIBLE),
          // The programme isn't ticked off.
          done: point.done && time === null,
        };
      })
      .filter((point) => point.text.length > 0)
      .slice(0, MAX_POINTS),
  };
}
