import "server-only";
import type { BetaContentBlock } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { recordAiUsage } from "@/lib/ai-usage";
import { getClaude } from "@/lib/claude";
import { fetchPage, readText } from "@/lib/fetch-page";
import { asArray, findNode, jsonBlocks, text } from "@/lib/structured-data";

// Reading one price off one page: the cheapest model, about a tenth of a cent.
const MODEL = "claude-haiku-5-5";
/** Characters of a page's text sent to Claude: the price is near the top of a product page. */
const MAX_TEXT = 30_000;

const PriceSchema = z.object({
  /** The product's current price in Danish kroner, e.g. 499 or 299.95, or null. */
  price: z.number().nullable(),
});

export const PROMPT = `Du får en side fra en webshop. Svar med varens aktuelle pris i danske kroner som tal (fx 499 eller 299.95): den pris, man betaler nu (tilbudsprisen, hvis varen er på tilbud), for selve varen på siden, ikke fragt, tilbehør eller andre varer. null, hvis siden ikke viser en pris i kroner for én vare.`;

/**
 * The price of the product on a shop's page, in øre, or null. Read for free from the page's
 * own data (schema.org Product, price meta tags) where it has it; else Claude reads the page's
 * text, or fetches the page itself when the shop refuses our server. A price from Claude only
 * counts when the page shows it.
 */
export async function readPagePrice(url: string): Promise<number | null> {
  let html: string | null = null;
  try {
    const { response } = await fetchPage(url, {
      timeout: 8000,
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
        accept: "text/html",
        "accept-language": "da-DK,da;q=0.9",
      },
    });
    if (response.ok) html = await readText(response);
  } catch {
    // Too slow or refused: Claude fetches it below.
  }
  try {
    if (html) {
      const structured = structuredPrice(html);
      if (structured !== null) return structured;
      const pageText = visibleText(html);
      if (!pageText) return null;
      return await askClaude(url, pageText.slice(0, MAX_TEXT), false);
    }
    return await askClaude(url, null, true);
  } catch (error) {
    console.error("Reading the price failed:", url, error);
    return null;
  }
}

/** A DKK price from schema.org Product data, price meta tags or itemprop="price". */
function structuredPrice(html: string): number | null {
  for (const data of jsonBlocks(html, "Product")) {
    const product = findNode(data, "Product");
    if (!product) continue;
    for (const offer of asArray(product.offers)) {
      if (!offer || typeof offer !== "object") continue;
      const node = offer as Record<string, unknown>;
      const currency = text(node.priceCurrency);
      if (currency && currency !== "DKK") continue;
      const price = toOre(node.price ?? node.lowPrice);
      if (price !== null) return price;
    }
  }
  const meta = (name: string) =>
    html.match(new RegExp(`<meta[^>]*(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)`, "i"))?.[1] ??
    html.match(new RegExp(`<meta[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, "i"))?.[1];
  const currency = meta("product:price:currency") ?? meta("og:price:currency");
  if (!currency || currency.toUpperCase() === "DKK") {
    const price = toOre(meta("product:price:amount") ?? meta("og:price:amount"));
    if (price !== null) return price;
  }
  return toOre(html.match(/itemprop=["']price["'][^>]*content=["']([^"']+)/i)?.[1]);
}

/** "1.299,95", "1.299", "1299.95" or 1299.95 as øre; null if it isn't a sensible price. */
function toOre(value: unknown): number | null {
  if (typeof value === "number") return value > 0 && value < 1_000_000 ? Math.round(value * 100) : null;
  if (typeof value !== "string") return null;
  // Without the dot of "kr." or the comma of "499,-" at the end.
  let clean = value.replace(/[^\d.,]/g, "").replace(/[.,]+$/, "");
  if (/,\d{1,2}$/.test(clean)) clean = clean.replace(/\./g, "").replace(",", ".");
  // The Danish thousands dot. "499.000" is read as 499 with three decimals: few wishes cost half a million.
  else if (/^\d{1,2}\.\d{3}$/.test(clean)) clean = clean.replace(".", "");
  else clean = clean.replace(/,/g, "");
  const number = Number(clean);
  return Number.isFinite(number) && number > 0 && number < 1_000_000 ? Math.round(number * 100) : null;
}

/** The page's text without scripts, styles and tags. */
function visibleText(html: string): string {
  return text(html.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, " "));
}

/** Whether a page's text shows the price (as 499, 499,-, 499,00 or 1.499,95). */
function shows(pageText: string, ore: number): boolean {
  const kroner = Math.floor(ore / 100);
  const thousands = kroner.toLocaleString("da-DK");
  const digits = pageText.replace(/\s+/g, "");
  return [String(kroner), thousands].some((form) => new RegExp(`(^|[^\\d.])${form.replace(/\./g, "\\.")}([,.:-]|$|[^\\d])`).test(digits));
}

async function askClaude(url: string, pageText: string | null, fetchIt: boolean): Promise<number | null> {
  const response = await getClaude().beta.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    output_config: { effort: "low", format: betaZodOutputFormat(PriceSchema) },
    tools: fetchIt
      ? [{ type: "web_fetch_20250910", name: "web_fetch", max_uses: 1, max_content_tokens: 8000 }]
      : undefined,
    system: PROMPT,
    messages: [
      {
        role: "user",
        content: fetchIt ? `Hent siden med web_fetch: ${url}` : `Side: ${url}\n\n${pageText}`,
      },
    ],
  });
  await recordAiUsage("link-price", MODEL, response.usage);
  const price = toOre(response.parsed_output?.price ?? null);
  if (price === null) return null;
  const seen = fetchIt ? fetchedText(response.content) : pageText;
  return seen && shows(seen, price) ? price : null;
}

function fetchedText(content: BetaContentBlock[]): string | null {
  for (const block of content) {
    if (block.type === "web_fetch_tool_result" && block.content.type === "web_fetch_result") {
      const source = block.content.content.source;
      if (source.type === "text") return source.data;
    }
  }
  return null;
}
