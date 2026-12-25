import "server-only";
import type { BetaContentBlock, BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { gt, sql } from "drizzle-orm";
import { getClaude } from "@/lib/claude";
import { fetchPage } from "@/lib/fetch-page";
import { db, schema } from "@/lib/db";
import { MIN_SHOP_RATING, linkDomain, parseLink } from "@/lib/list-types";
import { recordAiUsage } from "@/lib/ai-usage";

// Mostly reading pages. Haiku costs a twentieth of Sonnet per token; a lookup with Sonnet,
// web searches to find the product and no caching cost about 1 $.
const MODEL = "claude-haiku-5-5";
/** TrustScores read within this many days are reused instead of fetching Trustpilot again. */
const RATING_DAYS = 30;
/** A server-side search/fetch turn can pause; continue it at most this many times. */
const MAX_CONTINUATIONS = 3;

const ShopSchema = z.object({
  /**
   * "shop": a shop's own page was found. "product": the product was found on PriceRunner, but
   * no shop page. "search": the wish fits several products (or none): link to the search.
   */
  kind: z.enum(["shop", "product", "search"]),
  /** The product's PriceRunner page (https://www.pricerunner.dk/pl/…), or null. */
  productUrl: z.string().nullable(),
  /** The shop's own product page, copied exactly from a search result or fetched page, or null. */
  url: z.string().nullable(),
  /** Where the shop's rating is from: PriceRunner's own shop rating on the product page, or Trustpilot. */
  ratingSource: z.enum(["pricerunner", "trustpilot"]).nullable(),
  /** The shop's Trustpilot page, e.g. https://www.trustpilot.com/review/www.saxo.com, or null. */
  trustpilotUrl: z.string().nullable(),
  /** The shop's rating, e.g. 4.3, or null. */
  rating: z.number().nullable(),
  /** The shop's price on the PriceRunner page in kroner, e.g. 969 or 299.95, or null. */
  price: z.number().nullable(),
});

const MIN = MIN_SHOP_RATING.toLocaleString("da-DK");

export const SYSTEM_PROMPT = `Du finder, hvor et ønske fra en dansk families ønskeseddel kan købes billigst, via PriceRunner.

1. Søg efter "site:pricerunner.dk <ønsket>" med web_search (PriceRunners egen søgeside kan ikke hentes). Er produktet ikke blandt resultaterne, så søg én gang til uden site: og med en kortere form af ønsket, fx "Pitch Black Booster Bundle pricerunner". Er der blandt resultaterne ét PriceRunner-produkt (https://www.pricerunner.dk/pl/…), der klart er det ønskede, så hent dets produktside med web_fetch. Ønsket kan være skrevet anderledes end produktets navn (fx er "Pitch Black - Booster Bundle - Pokemon kort" det samme som "Pokémon ME05 Mega Evolution: Pitch Black Booster Pack Bundle"). Passer flere forskellige produkter (fx forskellige størrelser, udgaver eller modeller), er ønsket for generelt, eller findes intet, så stop og svar kind "search".
2. Produktsiden viser butikkerne med pris og PriceRunners butiksvurdering, fx "Sneakerground 5.0 (17) … 399 kr.". Gå butikkerne igennem fra den laveste pris, og find deres vurdering:
   a. Står butikken under "Kendte Trustpilot-scorer" i beskeden, så brug den (ratingSource "trustpilot").
   b. Ellers: viser produktsiden en butiksvurdering med mindst 3 anmeldelser, så brug den (ratingSource "pricerunner").
   c. Ellers: søg efter "<butikkens domæne> trustpilot" med web_search, og hent butikkens Trustpilot-side med web_fetch. Læs TrustScore (fx "rated … with 4.4 / 5"). En score fra et søgeresultat tæller ikke.
   Vælg den billigste butik med en vurdering på mindst ${MIN}. Spring markedspladser med mange sælgere over.
3. Find butikkens egen side med varen: søg efter "<butikkens navn> <produktets navn>" med web_search, og brug adressen på butikkens eget domæne. Brug aldrig PriceRunners "Til butik"-links eller andre videresendelser. Finder du ikke siden efter et par søgninger, så tag den næste butik.
4. Finder du ingen butik med en egen side, så svar kind "product".

Svar:
- kind: "shop", "product" eller "search".
- productUrl: PriceRunners produktside, som du hentede (null ved "search").
- url: butikkens egen produktside, kopieret nøjagtigt fra søgeresultatet eller den hentede side; null, hvis kind ikke er "shop". Find aldrig selv på en adresse.
- ratingSource, trustpilotUrl, rating: butikkens vurdering, som i trin 2 (trustpilotUrl null ved "pricerunner").
- price: butikkens pris på produktsiden i kroner, som tal (fx 969 eller 299.95), eller null.`;

export type ShopFind = {
  url: string;
  /** The shop's rating and where it is from (Trustpilot or PriceRunner); null for a PriceRunner link. */
  rating: number | null;
  reviewsUrl: string | null;
  /** The price at that shop in øre, and the price comparison page it is from, when known. */
  priceOre: number | null;
  priceSource: string | null;
};

const PRICERUNNER = /(^|\.)pricerunner\.(dk|com)$/i;

/** PriceRunner's search for the wish, e.g. https://www.pricerunner.dk/results?q=Pitch%20Black. */
const searchUrl = (wish: string) => `https://www.pricerunner.dk/results?q=${encodeURIComponent(wish.trim())}`;

/**
 * Looks a wish up on PriceRunner. One clear product: the cheapest shop on its page rated at
 * least MIN_SHOP_RATING (a remembered Trustpilot score, else PriceRunner's own shop rating, else
 * Trustpilot), linked on its own product page; failing that, the product's PriceRunner page.
 * Several possible products (or none): PriceRunner's search page.
 *
 * Checked here, not taken on trust: the product page was fetched; the shop's URL came from the
 * search results or a fetched page, and still exists (no 404); its rating is on the fetched
 * PriceRunner page by its name, or on its fetched (or remembered) Trustpilot page; the price is
 * shown on the product page. Returns null only when the result is the link the wish already has.
 */
export async function findWishShop(wish: string, exclude: string | null): Promise<ShopFind | null> {
  const known = await knownRatings();
  const search = searchUrl(wish);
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
  const unlessExcluded = (found: ShopFind) => (exclude && comparable(exclude) === comparable(found.url) ? null : found);
  const plain = (url: string): ShopFind => ({ url, rating: null, reviewsUrl: null, priceOre: null, priceSource: null });

  // A chosen page that turns out to be gone is sent back once, for another shop.
  let deadLinksReported = 0;
  // So is a shop that PriceRunner rates well but Trustpilot does not.
  let lowRatingsReported = 0;
  for (let attempt = 0; attempt <= MAX_CONTINUATIONS + 1; attempt++) {
    const response = await getClaude().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "low", format: betaZodOutputFormat(ShopSchema) },
      // Each search and fetch turn reads the whole conversation again (the fetched pages too):
      // cached, those repeats cost a tenth. The API adds cache points after the tool results.
      cache_control: { type: "ephemeral" },
      tools: [
        // The versions without dynamic filtering: newer ones run searches and fetches through
        // code execution, which takes many more turns and hides the fetched pages from the
        // checks below.
        {
          type: "web_search_20250305",
          name: "web_search",
          max_uses: 6,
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

    // The product page counts only if it was fetched and is a PriceRunner product page.
    const productKey = chosen?.productUrl ? comparable(chosen.productUrl) : null;
    const productPage = productKey ? fetched.get(productKey) : undefined;
    const product =
      productKey && productPage !== undefined && PRICERUNNER.test(new URL(productKey).hostname) && new URL(productKey).pathname.startsWith("/pl/")
        ? chosen!.productUrl!.trim()
        : null;
    const fallback = () => unlessExcluded(plain(product ?? search));

    if (!chosen || chosen.kind === "search" || !product) {
      if (chosen?.kind !== "search") console.warn("Wish shop: no fetched product page, linking the search", log);
      return unlessExcluded(plain(search));
    }
    if (chosen.kind === "product" || !chosen.url) return fallback();

    const url = parseLink(chosen.url);
    const key = url && comparable(url);
    if (!url || !key || !(searched.has(key) || fetched.has(key) || linkedFromShopPage(url, fetched))) {
      console.warn("Wish shop: URL not from the results", log);
      return fallback();
    }
    const shop = shopDomain(url);
    if (COMPARISON_SITES.test(shop) || (exclude && linkDomain(exclude) === linkDomain(url))) return fallback();

    // A Trustpilot score we already have wins over PriceRunner's own rating: it is fairer.
    const rememberedForShop = [...known].find(([domain]) => shop === domain || shop.endsWith(`.${domain}`))?.[1];
    let rating: number | null = null;
    let reviewsUrl: string | null = null;
    if (rememberedForShop) {
      rating = rememberedForShop.rating;
      reviewsUrl = rememberedForShop.reviewsUrl;
    } else if (chosen.ratingSource === "pricerunner") {
      // PriceRunner's own shop rating: the fetched product page must show it by the shop's name.
      if (chosen.rating !== null && showsRatingBy(productPage!, shop, chosen.rating)) {
        rating = chosen.rating;
        reviewsUrl = product;
        // Those are often a handful of reviews: the shop's TrustScore decides when it has one.
        const trusted = await lookUpRating(url);
        if (trusted) ({ rating, reviewsUrl } = trusted);
        if (trusted && trusted.rating < MIN_SHOP_RATING && lowRatingsReported++ === 0) {
          messages.push(
            { role: "assistant", content: response.content },
            {
              role: "user",
              content: `${shop} har kun ${trusted.rating.toLocaleString("da-DK")} på Trustpilot. Tag den næste butik på produktsiden, og svar igen.`,
            },
          );
          continue;
        }
      }
    } else if (chosen.trustpilotUrl) {
      // The shop's Trustpilot page must have been fetched, and be the page for this shop.
      const reviewsKey = comparable(chosen.trustpilotUrl);
      const reviewsPage = reviewsKey ? fetched.get(reviewsKey) : undefined;
      const reviewed = reviewsKey ? trustpilotDomain(reviewsKey) : null;
      if (reviewsPage !== undefined && reviewed && (shop === reviewed || shop.endsWith(`.${reviewed}`))) {
        rating = readTrustScore(reviewsPage) ?? chosen.rating;
        const reviews = new URL(chosen.trustpilotUrl.trim());
        reviewsUrl = `${reviews.origin}${reviews.pathname}`;
      }
    }
    if (rating === null || !(rating >= MIN_SHOP_RATING && rating <= 5)) {
      console.warn("Wish shop: rating unconfirmed or too low", { ...log, rating });
      return fallback();
    }

    // Search results can be old: a product page that is gone (404, or sent on to the front page) is no use.
    if (await pageIsGone(url)) {
      console.warn("Wish shop: the shop's page is gone", log);
      if (deadLinksReported++ > 0) return fallback();
      messages.push(
        { role: "assistant", content: response.content },
        {
          role: "user",
          content: `Siden ${url} findes ikke længere (404). Tag den næste butik på produktsiden, og svar igen.`,
        },
      );
      continue;
    }

    // The price only counts if the product page shows it, with the shop's name.
    const priceOk =
      chosen.price !== null &&
      chosen.price > 0 &&
      showsPrice(productPage!, chosen.price) &&
      productPage!.toLowerCase().replace(/\s+/g, "").includes(shopName(shop));
    if (chosen.price !== null && !priceOk) console.warn("Wish shop: price not confirmed, left out", log);

    return unlessExcluded({
      url,
      rating: Math.round(rating * 10) / 10,
      reviewsUrl,
      priceOre: priceOk ? Math.round(chosen.price! * 100) : null,
      priceSource: priceOk ? product : null,
    });
  }
  return unlessExcluded(plain(search));
}

/**
 * Whether a shop's product page is gone: it answers 404 or 410, or sends us on to the front
 * page. Anything else (also a shop that blocks us, or no answer in time) counts as there.
 */
async function pageIsGone(url: string): Promise<boolean> {
  try {
    const { response, url: ended, redirected } = await fetchPage(url, {
      timeout: 6000,
      headers: { "user-agent": "Mozilla/5.0 (compatible; Familien/1.0)", accept: "text/html" },
    });
    void response.body?.cancel();
    if (response.status === 404 || response.status === 410) return true;
    return redirected && new URL(ended).pathname.replace(/\/+$/, "") === "";
  } catch {
    return false;
  }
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

/**
 * Whether a price comparison page shows this rating right after the shop's name, as
 * PriceRunner does ("Epic Panda 5.0 (3)"). Spaces are ignored, so "Epic Panda" matches epicpanda.dk.
 */
function showsRatingBy(page: string, shop: string, rating: number): boolean {
  const text = page.toLowerCase().replace(/\s+/g, "");
  const name = shopName(shop);
  const forms = [rating.toFixed(1), rating.toFixed(1).replace(".", ",")];
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    const after = text.slice(at + name.length, at + name.length + 40);
    if (forms.some((form) => after.includes(form))) return true;
  }
  return false;
}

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
    return new Map(
      rows.flatMap(({ domain, rating, reviewsUrl }) =>
        rating !== null && reviewsUrl !== null ? [[domain, { rating, reviewsUrl }] as const] : [],
      ),
    );
  } catch (error) {
    // Without them it just looks the shops up on Trustpilot.
    console.error("Reading shop ratings failed:", error);
    return new Map();
  }
}

/**
 * The Trustpilot score we already have for a link's shop (from earlier lookups, any age), or
 * null. Shown at once on a link typed by hand; a shop not known yet is looked up after (lookUpRating).
 */
export async function rememberedRating(url: string): Promise<ShopRating | null> {
  try {
    const shop = shopDomain(url);
    const rows = await db.select().from(schema.shopRatings);
    const row = rows
      .filter((entry) => shop === entry.domain || shop.endsWith(`.${entry.domain}`))
      .sort((a, b) => b.domain.length - a.domain.length)[0];
    return row ? asRating(row) : null;
  } catch (error) {
    console.error("Reading the shop's rating failed:", error);
    return null;
  }
}

export type ShopRating = { rating: number; reviewsUrl: string };

const asRating = (row: { rating: number | null; reviewsUrl: string | null }): ShopRating | null =>
  row.rating === null || row.reviewsUrl === null
    ? null
    : { rating: Math.round(row.rating * 10) / 10, reviewsUrl: row.reviewsUrl };

/** Whether a link is to a shop, and not to a price comparison (which has no score to show). */
export const isShopLink = (url: string) => !COMPARISON_SITES.test(shopDomain(url));

/** Whether a link's shop was looked up lately, with or without a score: lookUpRating then costs nothing. */
export async function wasRatingChecked(url: string): Promise<boolean> {
  return (await recentRating(shopDomain(url))) !== undefined;
}

/** What is remembered for a shop from a lookup that is still recent; undefined when nothing is. */
async function recentRating(shop: string) {
  const rows = await db
    .select()
    .from(schema.shopRatings)
    .where(gt(schema.shopRatings.checkedAt, sql`now() - make_interval(days => ${RATING_DAYS})`));
  return rows
    .filter((entry) => shop === entry.domain || shop.endsWith(`.${entry.domain}`))
    .sort((a, b) => b.domain.length - a.domain.length)
    .at(0);
}

export const RATING_PROMPT = `Hent butikkens Trustpilot-side med web_fetch. Kan den første adresse ikke hentes, så prøv den anden. Svar kun "ok".`;

/**
 * The TrustScore of a link's shop: from an earlier lookup when it is recent, else read from the
 * shop's Trustpilot page. Trustpilot refuses our server but lets Claude fetch the page (Haiku, a
 * twentieth of a cent). The score is read here from the fetched page, never from Claude's answer.
 * Null when the shop has none; that is remembered too, so it isn't looked up on every visit.
 */
export async function lookUpRating(url: string): Promise<ShopRating | null> {
  const shop = shopDomain(url);
  try {
    const row = await recentRating(shop);
    if (row) return asRating(row);

    const response = await getClaude().beta.messages.create({
      model: MODEL,
      max_tokens: 1000,
      output_config: { effort: "low" },
      tools: [
        {
          type: "web_fetch_20250910",
          name: "web_fetch",
          max_uses: 2,
          // The score is in the page's title, at the top.
          max_content_tokens: 2000,
          allowed_domains: ["trustpilot.com"],
        },
      ],
      system: RATING_PROMPT,
      messages: [
        {
          role: "user",
          content: `https://www.trustpilot.com/review/www.${shop}\nhttps://www.trustpilot.com/review/${shop}`,
        },
      ],
    });
    await recordAiUsage("shop-rating", MODEL, response.usage);

    const fetched = new Map<string, string>();
    collect(response.content, new Set(), fetched);
    for (const [page, text] of fetched) {
      const rating = trustpilotDomain(page) === shop ? readTrustScore(text) : null;
      // 0 is a page without reviews.
      if (rating === null || !(rating > 0 && rating <= 5)) continue;
      const reviewsUrl = page.replace("https://trustpilot.com", "https://www.trustpilot.com");
      await saveRating({ domain: shop, rating, reviewsUrl });
      return asRating({ rating, reviewsUrl });
    }
    // Remember "none" only when Trustpilot answered so, not when the fetching itself had trouble.
    const answers = response.content.filter((block) => block.type === "web_fetch_tool_result");
    const settled =
      answers.length > 0 &&
      answers.every(({ content }) => content.type === "web_fetch_result" || content.error_code === "url_not_accessible");
    if (settled) await saveRating({ domain: shop, rating: null, reviewsUrl: null });
    return null;
  } catch (error) {
    console.error("Looking up the shop's rating failed:", shop, error);
    return null;
  }
}

async function saveRating(row: { domain: string; rating: number | null; reviewsUrl: string | null }) {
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
  for (const row of rows) await saveRating(row);
}
