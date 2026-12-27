import "server-only";
import { and, eq, gt, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { fetchPage, readText } from "@/lib/fetch-page";
import { isShopLink, linkDomain } from "@/lib/list-types";

/** What e-mærket said of a shop is reused for this many days. */
const CHECK_DAYS = 30;
/** Stars from fewer customers than this say too little to be shown. */
const MIN_RATINGS = 3;

/** What e-mærket (the Danish mark for safe online shops) says of a shop. */
export type ShopTrust = {
  certified: boolean;
  /** Stars out of 5 from customers, only for shops that collect reviews at e-mærket. */
  rating: number | null;
  /** The shop's certificate page; null without the e-mærke. */
  certificateUrl: string | null;
};

const NOT_CERTIFIED: ShopTrust = { certified: false, rating: null, certificateUrl: null };

/** What we remember of a link's shop from a recent lookup, or null. */
export async function rememberedShop(link: string): Promise<ShopTrust | null> {
  try {
    const [row] = await db
      .select()
      .from(schema.shopRatings)
      .where(
        and(
          eq(schema.shopRatings.domain, linkDomain(link).toLowerCase()),
          isNotNull(schema.shopRatings.certified),
          gt(schema.shopRatings.checkedAt, sql`now() - make_interval(days => ${CHECK_DAYS})`),
        ),
      );
    return row ? { certified: row.certified!, rating: row.rating, certificateUrl: row.reviewsUrl } : null;
  } catch (error) {
    console.error("Reading a remembered shop failed:", error);
    return null;
  }
}

/**
 * Whether a link's shop has the e-mærke: remembered, or read from its public certificate page.
 * Null for price comparisons, and when e-mærket couldn't be reached or understood (not
 * remembered, so it is tried again next time).
 */
export async function lookUpShop(link: string): Promise<ShopTrust | null> {
  if (!isShopLink(link)) return null;
  const domain = linkDomain(link).toLowerCase();
  const known = await rememberedShop(link);
  if (known) return known;
  try {
    let trust = await readCertificate(domain);
    // "shop.example.dk" may be certified as "example.dk".
    const parent = domain.split(".").slice(-2).join(".");
    if (!trust.certified && parent !== domain) trust = await readCertificate(parent);
    const row = { certified: trust.certified, rating: trust.rating, reviewsUrl: trust.certificateUrl };
    await db
      .insert(schema.shopRatings)
      .values({ domain, ...row })
      .onConflictDoUpdate({ target: schema.shopRatings.domain, set: { ...row, checkedAt: sql`now()` } });
    return trust;
  } catch (error) {
    console.error("Looking up the shop at e-mærket failed:", domain, error);
    return null;
  }
}

/**
 * Reads https://certifikat.emaerket.dk/<domain>. A certified shop's page has structured data with
 * an active certification; an unknown shop's page is headed "Ukendt" (also with status 200).
 */
async function readCertificate(domain: string): Promise<ShopTrust> {
  const url = `https://certifikat.emaerket.dk/${encodeURIComponent(domain)}`;
  const { response } = await fetchPage(url, {
    timeout: 8000,
    headers: { "user-agent": "Mozilla/5.0 (compatible; Familien/1.0)", accept: "text/html" },
  });
  if (response.status === 404) {
    void response.body?.cancel();
    return NOT_CERTIFIED;
  }
  if (!response.ok) throw new Error(`e-mærket answered ${response.status}`);
  const html = await readText(response);
  const store = structuredData(html).find((entry) => entry["@type"] === "OnlineStore");
  if (store) {
    if (!/\/CertificationActive$/.test(store.hasCertification?.certificationStatus ?? "")) return NOT_CERTIFIED;
    const { ratingValue, ratingCount } = store.aggregateRating ?? {};
    const rating = Number(ratingValue);
    const isShown = Number(ratingCount) >= MIN_RATINGS && rating > 0 && rating <= 5;
    return { certified: true, rating: isShown ? Math.round(rating * 10) / 10 : null, certificateUrl: url };
  }
  if (/<h1[^>]*>\s*Ukendt\s*</.test(html)) return NOT_CERTIFIED;
  throw new Error("The certificate page looks different than expected");
}

type StructuredData = {
  "@type"?: string;
  hasCertification?: { certificationStatus?: string };
  aggregateRating?: { ratingValue?: number | string; ratingCount?: number | string };
};

/** The page's JSON-LD blocks that can be read. */
function structuredData(html: string): StructuredData[] {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(([, json]) => {
    try {
      return [JSON.parse(json) as StructuredData];
    } catch {
      return [];
    }
  });
}
