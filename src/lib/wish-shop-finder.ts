import "server-only";
import type { BetaContentBlock, BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { gt, sql } from "drizzle-orm";
import { getClaude } from "@/lib/claude";
import { db, schema } from "@/lib/db";
import { MIN_SHOP_RATING, linkDomain, parseLink } from "@/lib/list-types";
import { recordAiUsage } from "@/lib/ai-usage";

// Mostly searching and reading pages: Sonnet does it as well as Opus, and faster.
const MODEL = "claude-sonnet-5-5";
/** TrustScores read within this many days are reused instead of fetching Trustpilot again. */
const RATING_DAYS = 30;
/** A server-side search/fetch turn can pause; continue it at most this many times. */
const MAX_CONTINUATIONS = 3;

const ShopSchema = z.object({
  /** The shop's own product page, copied exactly from a search result or fetched page, or null. */
  url: z.string().nullable(),
  /** The shop's Trustpilot page, e.g. https://www.trustpilot.com/review/www.saxo.com, or null. */
  trustpilotUrl: z.string().nullable(),
  /** The shop's TrustScore read from that page, e.g. 4.3, or null. */
  rating: z.number().nullable(),
  /** The price comparison page (Prisjagt or PriceRunner) the price was read from, or null. */
  comparisonUrl: z.string().nullable(),
  /** The shop's price there in kroner, e.g. 969 or 299.95, or null. */
  price: z.number().nullable(),
});

const MIN = MIN_SHOP_RATING.toLocaleString("da-DK");

const SYSTEM_PROMPT = `Du finder den billigste webshop, hvor et ønske fra en dansk families ønskeseddel kan købes, blandt butikker med gode anmeldelser på Trustpilot.

1. Find varen på en dansk prissammenligning: søg efter "<varen> prisjagt" med web_search (eller "<varen> pricerunner"), og hent varens produktside med web_fetch, fx https://prisjagt.dk/product.php?p=… eller https://www.pricerunner.dk/pl/…. web_fetch kan kun hente adresser, der har stået i et søgeresultat. Tjek, at det er den samme vare (samme model, udgave og størrelse). Siden viser butikkerne med deres priser, fx "Proshop, LEGO City 60337 Eksprestog, 969 kr.".
2. Gå butikkerne igennem fra den billigste. Står butikken under "Kendte Trustpilot-scorer" i beskeden, så brug den score og spring Trustpilot over. Ellers: søg efter "<butikkens domæne> trustpilot" med web_search, og hent butikkens Trustpilot-side (fx https://www.trustpilot.com/review/www.proshop.dk) med web_fetch. Læs TrustScore (fx "rated … with 4.4 / 5"). Hent altid siden med web_fetch: en score fra søgeresultatet tæller ikke, for den kan ikke tjekkes. Vælg den billigste butik med en TrustScore på mindst ${MIN}. Spring markedspladser med mange sælgere over.
3. Find butikkens egen side med varen: søg efter "<butikkens navn> <varens navn>" med web_search, og brug adressen på butikkens eget domæne. Brug aldrig prissammenligningens "Til butik"-links eller andre videresendelser.
4. Findes varen ikke på en prissammenligning, så find den i en dansk webshop med web_search som en produktside, tjek butikken på Trustpilot på samme måde, og svar med comparisonUrl og price null.

Svar:
- url: adressen på butikkens egen produktside, kopieret nøjagtigt fra søgeresultatet eller den hentede side. Find aldrig selv på en adresse. null, hvis du ikke fandt varen i en butik med mindst ${MIN} stjerner.
- trustpilotUrl: adressen på butikkens Trustpilot-side, som du hentede eller som stod ved den kendte score.
- rating: butikkens TrustScore fra Trustpilot-siden eller listen, som tal (fx 4.3).
- comparisonUrl: prissammenligningens side for varen, som du hentede, eller null.
- price: butikkens pris på den side i kroner, som tal (fx 969 eller 299.95), eller null.`;

export type ShopFind = {
  url: string;
  rating: number;
  reviewsUrl: string;
  /** The price at that shop in øre, and the price comparison page it is from, when known. */
  priceOre: number | null;
  priceSource: string | null;
};

/**
 * Looks a wish up on a price comparison (Prisjagt, or PriceRunner when its page can be read)
 * and returns the cheapest shop rated at least MIN_SHOP_RATING on Trustpilot, with a link to
 * the shop's own product page. Without a price comparison page, any such shop (no price).
 *
 * Checked here, not taken on trust: the product URL came from the search results or a fetched
 * page; the shop's Trustpilot page was fetched, is for that shop, and its score (read by us)
 * is high enough; the price is only kept when the price comparison page was fetched and shows
 * it. Returns null if nothing fitting was found.
 */
export async function findWishShop(wish: string, exclude: string | null): Promise<ShopFind | null> {
  const known = await knownRatings();
  const request = [
    `Ønske: ${wish}`,
    exclude ? `Familien vil have en anden butik end ${linkDomain(exclude)}.` : null,
    known.size > 0
      ? `Kendte Trustpilot-scorer (læst inden for ${RATING_DAYS} dage):\n${[...known]
          .map(([domain, { rating, reviewsUrl }]) => `- ${domain}: ${rating.toLocaleString("da-DK")} (${reviewsUrl})`)
          .join("\n")}`
      : null,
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
        // The versions without dynamic filtering: newer ones run searches and fetches through
        // code execution, which takes many more turns and hides the fetched pages from the
        // checks below.
        {
          type: "web_search_20250305",
          name: "web_search",
          max_uses: 8,
          user_location: { type: "approximate", country: "DK" },
        },
        { type: "web_fetch_20250910", name: "web_fetch", max_uses: 6, max_content_tokens: 12000 },
      ],
      system: SYSTEM_PROMPT,
      messages,
    });
    await recordAiUsage("find-shop", MODEL, response.usage);

    collect(response.content, searched, fetched);
    await rememberRatings(fetched);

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
    if (!url || !key || !(searched.has(key) || fetched.has(key) || linkedFromShopPage(url, fetched))) {
      console.warn("Wish shop: URL not from the results", log);
      return null;
    }
    const shop = shopDomain(url);
    if (COMPARISON_SITES.test(shop)) {
      console.warn("Wish shop: link is the price comparison, not the shop", log);
      return null;
    }
    if (exclude && linkDomain(exclude) === linkDomain(url)) return null;

    // The Trustpilot page must have been fetched (now, or for a score we remember), and be
    // the page for this shop.
    const reviewsKey = comparable(chosen.trustpilotUrl);
    const reviewsPage = reviewsKey ? fetched.get(reviewsKey) : undefined;
    const reviewed = reviewsKey ? trustpilotDomain(reviewsKey) : null;
    const remembered = reviewed ? known.get(reviewed) : undefined;
    if (!reviewsKey || (reviewsPage === undefined && !remembered) || !reviewed || (shop !== reviewed && !shop.endsWith(`.${reviewed}`))) {
      console.warn("Wish shop: Trustpilot page not fetched or for another shop", log);
      return null;
    }

    // Our own reading of the page wins; Claude's only counts when the page shows no score we can read.
    const rating =
      reviewsPage !== undefined ? (readTrustScore(reviewsPage) ?? chosen.rating) : remembered!.rating;
    if (rating === null || !(rating >= MIN_SHOP_RATING && rating <= 5)) {
      console.warn("Wish shop: rating too low or unknown", { ...log, rating });
      return null;
    }

    // The price only counts if the fetched price comparison page shows it, with the shop's name.
    const comparisonKey = chosen.comparisonUrl ? comparable(chosen.comparisonUrl) : null;
    const comparisonPage = comparisonKey ? fetched.get(comparisonKey) : undefined;
    const priceOk =
      chosen.price !== null &&
      chosen.price > 0 &&
      comparisonKey !== null &&
      comparisonPage !== undefined &&
      COMPARISON_SITES.test(new URL(comparisonKey).hostname) &&
      showsPrice(comparisonPage, chosen.price) &&
      comparisonPage.toLowerCase().includes(shopName(shop));
    if (chosen.price !== null && !priceOk) console.warn("Wish shop: price not confirmed, left out", log);

    const reviews = new URL(chosen.trustpilotUrl.trim());
    return {
      url,
      rating: Math.round(rating * 10) / 10,
      reviewsUrl: `${reviews.origin}${reviews.pathname}`,
      priceOre: priceOk ? Math.round(chosen.price! * 100) : null,
      priceSource: priceOk ? chosen.comparisonUrl!.trim() : null,
    };
  }
  return null;
}

/** Whether a fetched page on the same shop links to this URL (e.g. a series page listing the product). */
function linkedFromShopPage(url: string, fetched: Map<string, string>): boolean {
  const target = new URL(url);
  const host = target.hostname.replace(/^www\./, "");
  if (target.pathname.length < 5) return false;
  for (const [pageUrl, text] of fetched) {
    if (new URL(pageUrl).hostname.replace(/^www\./, "") === host && text.includes(target.pathname)) return true;
  }
  return false;
}

/** Danish price comparison sites "Find side" reads prices from. */
const COMPARISON_SITES = /(^|\.)(prisjagt\.dk|pricerunner\.dk|pricerunner\.com)$/i;

/** "proshop" for proshop.dk: how a price comparison names the shop. */
const shopName = (domain: string) => domain.split(".").slice(-2)[0].toLowerCase();

/** Whether the page shows this price in kroner: "969 kr.", "1.022 kr", "299,95 kr", "969,-". */
function showsPrice(page: string, kroner: number): boolean {
  const text = page.replace(/\u00a0/g, " ");
  const whole = Number.isInteger(kroner);
  const forms = new Set([
    kroner.toLocaleString("da-DK", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }),
    kroner.toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    kroner.toLocaleString("da-DK", { useGrouping: false, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }),
  ]);
  return [...forms].some((form) =>
    new RegExp(`(^|[^\\d.,])${form.replace(/[.,]/g, (c) => "\\" + c)}\\s*(kr|,-|DKK)`, "i").test(text),
  );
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

/** TrustScores read within RATING_DAYS, by shop domain. */
async function knownRatings(): Promise<Map<string, { rating: number; reviewsUrl: string }>> {
  try {
    const rows = await db
      .select()
      .from(schema.shopRatings)
      .where(gt(schema.shopRatings.checkedAt, sql`now() - make_interval(days => ${RATING_DAYS})`));
    return new Map(rows.map((row) => [row.domain, { rating: row.rating, reviewsUrl: row.reviewsUrl }]));
  } catch (error) {
    // Without them it just looks the shops up on Trustpilot.
    console.error("Reading shop ratings failed:", error);
    return new Map();
  }
}

/** Saves the score of every Trustpilot page that was fetched, for the next lookups. */
async function rememberRatings(fetched: Map<string, string>) {
  const rows = [...fetched].flatMap(([url, text]) => {
    const domain = trustpilotDomain(url);
    const rating = domain ? readTrustScore(text) : null;
    if (!domain || rating === null || !(rating >= 0 && rating <= 5)) return [];
    const page = new URL(url);
    // The keys dropped "www."; trustpilot.com answers on www.
    if (page.hostname === "trustpilot.com") page.hostname = "www.trustpilot.com";
    return [{ domain, rating, reviewsUrl: `${page.origin}${page.pathname}` }];
  });
  for (const row of rows) {
    try {
      await db
        .insert(schema.shopRatings)
        .values(row)
        .onConflictDoUpdate({
          target: schema.shopRatings.domain,
          set: { rating: row.rating, reviewsUrl: row.reviewsUrl, checkedAt: sql`now()` },
        });
    } catch (error) {
      console.error("Saving a shop rating failed:", error);
    }
  }
}
