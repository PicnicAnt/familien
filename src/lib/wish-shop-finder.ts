import "server-only";
import type { BetaContentBlock, BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { getClaude } from "@/lib/claude";
import { MIN_SHOP_RATING, linkDomain, parseLink } from "@/lib/list-types";

const MODEL = "claude-opus-5-5";
/** A server-side search/fetch turn can pause; continue it at most this many times. */
const MAX_CONTINUATIONS = 3;

const ShopSchema = z.object({
  /** The product page, copied exactly from a search result or fetched page, or null. */
  url: z.string().nullable(),
  /** The shop's Trustpilot page, e.g. https://dk.trustpilot.com/review/saxo.com, or null. */
  trustpilotUrl: z.string().nullable(),
  /** The shop's TrustScore read from that page, e.g. 4.3, or null. */
  rating: z.number().nullable(),
});

const SYSTEM_PROMPT = `Du finder en webshop, hvor et ønske fra en dansk families ønskeseddel kan købes, og tjekker butikkens anmeldelser på Trustpilot.

1. Søg efter varen med web_search. Foretræk danske webshops, der sender til Danmark, og priser i kroner.
   Vælg en side med selve varen (en produktside), ikke en søgeside, en kategoriside, en prissammenligning eller en markedsplads med mange sælgere.
2. Slå butikken op på Trustpilot: søg efter "<butikkens domæne> trustpilot" med web_search, og hent butikkens Trustpilot-side (fx https://www.trustpilot.com/review/www.saxo.com) fra søgeresultatet med web_fetch. web_fetch kan kun hente adresser, der har stået i et søgeresultat. Læs butikkens TrustScore på siden (fx "rated … with 4.4 / 5").
3. Vælg kun en butik med en TrustScore på mindst ${MIN_SHOP_RATING.toLocaleString("da-DK")}. Har butikken en lavere score, ingen Trustpilot-side, eller kan siden ikke hentes, så find varen i en anden butik og tjek den.

Svar:
- url: produktsidens adresse, kopieret nøjagtigt fra søgeresultatet eller den hentede side. Find aldrig selv på en adresse. null, hvis du ikke fandt varen i en butik med mindst ${MIN_SHOP_RATING.toLocaleString("da-DK")} stjerner.
- trustpilotUrl: adressen på butikkens Trustpilot-side, som du hentede.
- rating: butikkens TrustScore fra Trustpilot-siden, som tal (fx 4.3).`;

export type ShopFind = { url: string; rating: number; reviewsUrl: string };

/**
 * Searches the web for a shop that sells a wish, rated at least MIN_SHOP_RATING on Trustpilot.
 * Only accepted when the product URL came from the search results or a fetched page, the
 * shop's Trustpilot page was actually fetched and is for that shop, and the rating read from
 * it (by us, when the page shows it) is high enough. Returns null if nothing fitting was found.
 */
export async function findWishShop(wish: string, exclude: string | null): Promise<ShopFind | null> {
  const request = [
    `Ønske: ${wish}`,
    exclude ? `Familien vil have en anden butik end ${linkDomain(exclude)}.` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const messages: BetaMessageParam[] = [{ role: "user", content: request }];
  const searched = new Set<string>();
  const fetched = new Map<string, string>();

  for (let attempt = 0; attempt <= MAX_CONTINUATIONS; attempt++) {
    const response = await getClaude().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      // If a safety classifier declines, the API retries on a suitable fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ShopSchema) },
      tools: [
        {
          type: "web_search_20260318",
          name: "web_search",
          max_uses: 5,
          user_location: { type: "approximate", country: "DK" },
        },
        { type: "web_fetch_20260318", name: "web_fetch", max_uses: 5, max_content_tokens: 8000 },
      ],
      system: SYSTEM_PROMPT,
      messages,
    });

    collect(response.content, searched, fetched);

    if (response.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: response.content });
      continue;
    }
    if (response.stop_reason === "refusal") throw new Error("Claude declined to find a shop");

    const chosen = response.parsed_output;
    const log = { wish, chosen, searched: [...searched], fetched: [...fetched.keys()] };
    if (!chosen?.url || !chosen.trustpilotUrl) {
      console.warn("Wish shop: none chosen", log);
      return null;
    }

    const url = parseLink(chosen.url);
    const key = url && comparable(url);
    if (!url || !key || !(searched.has(key) || fetched.has(key))) {
      console.warn("Wish shop: URL not from the results", log);
      return null;
    }
    if (exclude && linkDomain(exclude) === linkDomain(url)) return null;

    // The Trustpilot page must have been fetched, and be the page for this shop.
    const reviewsKey = comparable(chosen.trustpilotUrl);
    const reviewsPage = reviewsKey ? fetched.get(reviewsKey) : undefined;
    const reviewed = reviewsKey ? trustpilotDomain(reviewsKey) : null;
    const shop = shopDomain(url);
    if (!reviewsKey || reviewsPage === undefined || !reviewed || (shop !== reviewed && !shop.endsWith(`.${reviewed}`))) {
      console.warn("Wish shop: Trustpilot page not fetched or for another shop", log);
      return null;
    }

    // Our own reading of the page wins; Claude's only counts when the page shows no score we can read.
    const rating = readTrustScore(reviewsPage) ?? chosen.rating;
    if (rating === null || !(rating >= MIN_SHOP_RATING && rating <= 5)) {
      console.warn("Wish shop: rating too low or unknown", { ...log, rating });
      return null;
    }
    const reviews = new URL(chosen.trustpilotUrl.trim());
    return { url, rating: Math.round(rating * 10) / 10, reviewsUrl: `${reviews.origin}${reviews.pathname}` };
  }
  return null;
}

/** Remembers the URLs the web search returned and the text of the pages that were fetched. */
function collect(content: BetaContentBlock[], searched: Set<string>, fetched: Map<string, string>) {
  for (const block of content) {
    if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
      for (const result of block.content) {
        const key = comparable(result.url);
        if (key) searched.add(key);
      }
    }
    if (block.type === "web_fetch_tool_result" && block.content.type === "web_fetch_result") {
      const key = comparable(block.content.url);
      const source = block.content.content.source;
      if (key) fetched.set(key, source.type === "text" ? source.data : "");
    }
  }
}

/** http(s) URLs compared without fragment, trailing slash or "www.". */
function comparable(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";
    url.protocol = "https:";
    url.hostname = url.hostname.replace(/^www\./, "");
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** "saxo.com" for https://www.saxo.com/…; subdomains of the shop count as the shop. */
const shopDomain = (url: string) => new URL(url).hostname.replace(/^www\./, "").toLowerCase();

/** The shop a Trustpilot page is for: https://dk.trustpilot.com/review/saxo.com → "saxo.com". */
function trustpilotDomain(url: string): string | null {
  const parsed = new URL(url);
  if (!/(^|\.)trustpilot\.com$/.test(parsed.hostname)) return null;
  const match = /^\/review\/(?:www\.)?([^/?#]+)/i.exec(parsed.pathname);
  return match ? decodeURIComponent(match[1]).toLowerCase() : null;
}

/**
 * The shop's TrustScore on its Trustpilot page, from the page title ('rated "Excellent" with
 * 4.4 / 5 on Trustpilot'), or null. Not the star image ("TrustScore 4.5 out of 5"), which is
 * rounded to half stars, nor the other shops the page lists.
 */
function readTrustScore(text: string): number | null {
  const match = /(\d(?:[.,]\d)?)\s*\/\s*5\s+(?:on|på)\s+Trustpilot/i.exec(text);
  if (!match) return null;
  const value = Number(match[1].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}
